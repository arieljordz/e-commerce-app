import mongoose from 'mongoose';
import { ADMIN_CANCELLABLE, Order, SHIPPING_FEE_EDITABLE } from './order.model.js';
import { toAdminOrder, toAdminOrderSummary } from './orders.dto.js';
import { Payment, toPaymentDto } from '../payments/payment.model.js';
import { AuditLog } from '../audit-logs/auditLog.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { escapeRegex, pageMeta } from '../../utils/schemas.js';
import { formatPHP } from '../../utils/money.js';
import { ORDER_NUMBER_PATTERN } from './orderNumber.js';

/**
 * Fulfilment moves an admin may make (ARCHITECTURE §6.1/§6.3). Cancelling has its own
 * endpoint because it restocks and needs a reason.
 */
export const ADMIN_TRANSITIONS = Object.freeze({
  processing: ['placed'],
  packed: ['processing'],
  shipped: ['packed', 'delivery_failed'],
  delivered: ['shipped'],
  delivery_failed: ['shipped'],
  returned: ['delivery_failed'],
});

const NOTICES = {
  processing: ['Order is being prepared', 'We are preparing your items.'],
  packed: ['Order packed', 'Your order is packed and will be handed to the courier soon.'],
  shipped: ['Order shipped', 'Your order is on its way.'],
  delivered: ['Order delivered', 'Enjoy your purchase! You can now review the items.'],
  delivery_failed: [
    'Delivery attempt failed',
    'The courier could not deliver your order. The store will contact you.',
  ],
  returned: ['Order returned to the store', 'Your order came back to the store.'],
};

const invalidTransition = (from, to) =>
  ApiError.conflict('INVALID_STATE_TRANSITION', `An order that is ${from} cannot become ${to}`);
const changedMeanwhile = () =>
  ApiError.conflict(
    'INVALID_STATE_TRANSITION',
    'The order was changed by someone else. Reload it and try again.',
  );

/**
 * Admin order management. Every change is a conditional update on the state it
 * was checked against, so two admins (or an admin and the payment job) can never
 * apply conflicting changes; each is recorded in the audit log and the customer
 * timeline, and the customer gets an in-app notification after it commits.
 */
export function createAdminOrdersService({
  inventoryService,
  vouchersService,
  paymentsService,
  notificationsService,
  auditLogs,
}) {
  async function list({ status, paymentStatus, paymentMethod, q, from, to, page, limit }) {
    const filter = {};
    if (status) filter.status = status;
    if (paymentStatus) filter.paymentStatus = paymentStatus;
    if (paymentMethod) filter.paymentMethod = paymentMethod;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lt = to;
    }
    if (q) {
      const term = q.trim();
      if (ORDER_NUMBER_PATTERN.test(term.toUpperCase())) filter.orderNumber = term.toUpperCase();
      // Email prefix search (indexed on customerSnapshot.email).
      else filter['customerSnapshot.email'] = { $regex: `^${escapeRegex(term.toLowerCase())}` };
    }
    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(
          'orderNumber status paymentStatus paymentMethod paymentChannel totalCentavos currency items customerSnapshot placedAt',
        )
        .lean(),
      Order.countDocuments(filter),
    ]);
    return { data: orders.map(toAdminOrderSummary), meta: pageMeta({ page, limit }, total) };
  }

  async function load(orderNumber) {
    const order = await Order.findOne({ orderNumber }).lean();
    if (!order) throw ApiError.notFound('Order not found');
    return order;
  }

  async function detail(order) {
    const [payments, audit] = await Promise.all([
      Payment.find({ orderId: order._id }).sort({ createdAt: -1 }).lean(),
      AuditLog.find({ entityType: 'order', entityId: String(order._id) })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]);
    return {
      ...toAdminOrder(order),
      payments: payments.map((p) => ({
        ...toPaymentDto(p),
        providerReference: p.providerReference ?? null,
        paidAt: p.paidAt ?? null,
        failure: p.failure?.message ?? null,
        createdAt: p.createdAt,
      })),
      audit: audit.map((entry) => ({
        id: String(entry._id),
        action: entry.action,
        summary: entry.summary ?? null,
        actorEmail: entry.actorEmail ?? null,
        createdAt: entry.createdAt,
      })),
    };
  }

  async function get(orderNumber) {
    return detail(await load(orderNumber));
  }

  const historyEntry = (status, paymentStatus, actor, note) => ({
    status,
    paymentStatus,
    at: new Date(),
    actorType: 'admin',
    actorId: actor.id,
    note: note ?? null,
  });

  /** Fulfilment step: processing, packed, shipped, delivered, delivery_failed, returned. */
  async function transition(orderNumber, input, { actor, context }) {
    const { to, note } = input;
    const current = await load(orderNumber);
    if (!ADMIN_TRANSITIONS[to]?.includes(current.status)) {
      throw invalidTransition(current.status, to);
    }

    const now = new Date();
    const set = { status: to };
    let paymentStatus = current.paymentStatus;
    const cod = current.paymentMethod === 'cod';
    if (to === 'shipped') {
      set['shipment.shippedAt'] = current.shipment?.shippedAt ?? now;
      if (input.courierName !== undefined) set['shipment.courierName'] = input.courierName;
      if (input.trackingReference !== undefined) {
        set['shipment.trackingReference'] = input.trackingReference;
      }
    }
    if (to === 'delivered') {
      set['shipment.deliveredAt'] = now;
      if (cod) {
        // The admin confirms the rider collected the full amount.
        if (input.collectedAmountCentavos !== current.totalCentavos) {
          throw ApiError.conflict(
            'COLLECTION_AMOUNT_MISMATCH',
            `Confirm the amount collected: ${formatPHP(current.totalCentavos)} is due on this order`,
            { totalCentavos: current.totalCentavos },
          );
        }
        paymentStatus = 'collected';
        set.codCollection = {
          amountCentavos: input.collectedAmountCentavos,
          collectedAt: now,
          actorId: actor.id,
        };
      }
    }
    if (to === 'delivery_failed' && cod) paymentStatus = 'failed_collection';
    // A paid online order that comes back is refunded manually (BUSINESS_RULES).
    if (to === 'returned' && current.paymentStatus === 'paid') paymentStatus = 'refund_pending';
    set.paymentStatus = paymentStatus;

    const updated = await mongoose.connection.transaction(async (session) => {
      const order = await Order.findOneAndUpdate(
        { _id: current._id, status: current.status, paymentStatus: current.paymentStatus },
        { $set: set, $push: { statusHistory: historyEntry(to, paymentStatus, actor, note) } },
        { returnDocument: 'after', session, runValidators: true },
      ).lean();
      if (!order) throw changedMeanwhile();
      if (to === 'returned') {
        // The parcel is back: its items return to stock once.
        await inventoryService.returnForOrder(
          {
            orderId: order._id,
            orderNumber: order.orderNumber,
            items: order.items,
            type: 'return_received',
            actorId: actor.id,
          },
          { session },
        );
      }
      await auditLogs.record(
        {
          actor,
          action: 'order.status_changed',
          entityType: 'order',
          entityId: order._id,
          summary: `${order.orderNumber}: ${current.status} → ${to}${
            paymentStatus !== current.paymentStatus ? ` (payment ${paymentStatus})` : ''
          }`,
          changes: {
            before: { status: current.status, paymentStatus: current.paymentStatus },
            after: { status: to, paymentStatus },
          },
        },
        context,
        { session },
      );
      return order;
    });
    const [title, body] = NOTICES[to];
    await notificationsService?.orderNotice(updated, title, body);
    return detail(updated);
  }

  /** Admin cancellation up to packed: restocks, releases the voucher, settles the payment state. */
  async function cancel(orderNumber, { reason }, { actor, context }) {
    const current = await load(orderNumber);
    if (!ADMIN_CANCELLABLE.includes(current.status)) {
      throw invalidTransition(current.status, 'cancelled');
    }
    const paymentStatus =
      current.paymentStatus === 'paid'
        ? 'refund_pending'
        : ['pending', 'failed'].includes(current.paymentStatus)
          ? 'expired'
          : current.paymentStatus;

    const updated = await mongoose.connection.transaction(async (session) => {
      const order = await Order.findOneAndUpdate(
        { _id: current._id, status: current.status, paymentStatus: current.paymentStatus },
        {
          $set: {
            status: 'cancelled',
            paymentStatus,
            cancellation: { at: new Date(), actorType: 'admin', actorId: actor.id, reason },
          },
          $push: { statusHistory: historyEntry('cancelled', paymentStatus, actor, reason) },
        },
        { returnDocument: 'after', session, runValidators: true },
      ).lean();
      if (!order) throw changedMeanwhile();
      await inventoryService.returnForOrder(
        {
          orderId: order._id,
          orderNumber: order.orderNumber,
          items: order.items,
          type: 'order_cancelled',
          actorId: actor.id,
        },
        { session },
      );
      await vouchersService.release(order, { session });
      await auditLogs.record(
        {
          actor,
          action: 'order.cancelled',
          entityType: 'order',
          entityId: order._id,
          summary: `${order.orderNumber} cancelled: ${reason}`,
          changes: {
            before: { status: current.status, paymentStatus: current.paymentStatus },
            after: { status: 'cancelled', paymentStatus },
          },
        },
        context,
        { session },
      );
      return order;
    });
    if (updated.paymentMethod === 'online') await paymentsService?.closeAttempts(updated._id);
    await notificationsService?.orderNotice(
      updated,
      'Order cancelled by the store',
      paymentStatus === 'refund_pending' ? `${reason}. Your payment will be refunded.` : reason,
    );
    return detail(updated);
  }

  /** Unpaid COD orders only, before shipping; the total follows the fee. */
  async function changeShippingFee(
    orderNumber,
    { shippingFeeCentavos, reason },
    { actor, context },
  ) {
    const current = await load(orderNumber);
    if (
      current.paymentMethod !== 'cod' ||
      current.paymentStatus !== 'unpaid' ||
      !SHIPPING_FEE_EDITABLE.includes(current.status)
    ) {
      throw ApiError.conflict(
        'SHIPPING_FEE_LOCKED',
        'The shipping fee can only change on unpaid cash-on-delivery orders that have not shipped',
      );
    }
    if (shippingFeeCentavos === current.shippingFeeCentavos) return detail(current);
    const totalCentavos = current.subtotalCentavos - current.discountCentavos + shippingFeeCentavos;

    const updated = await mongoose.connection.transaction(async (session) => {
      const order = await Order.findOneAndUpdate(
        {
          _id: current._id,
          status: { $in: SHIPPING_FEE_EDITABLE },
          paymentStatus: 'unpaid',
          shippingFeeCentavos: current.shippingFeeCentavos,
        },
        {
          $set: { shippingFeeCentavos, totalCentavos },
          $push: {
            shippingFeeAdjustments: {
              fromCentavos: current.shippingFeeCentavos,
              toCentavos: shippingFeeCentavos,
              reason,
              actorId: actor.id,
              at: new Date(),
            },
          },
        },
        { returnDocument: 'after', session, runValidators: true },
      ).lean();
      if (!order) throw changedMeanwhile();
      await auditLogs.record(
        {
          actor,
          action: 'order.shipping_fee_changed',
          entityType: 'order',
          entityId: order._id,
          summary: `${order.orderNumber}: shipping ${formatPHP(current.shippingFeeCentavos)} → ${formatPHP(shippingFeeCentavos)} (${reason})`,
          changes: {
            before: {
              shippingFeeCentavos: current.shippingFeeCentavos,
              totalCentavos: current.totalCentavos,
            },
            after: { shippingFeeCentavos, totalCentavos },
          },
        },
        context,
        { session },
      );
      return order;
    });
    await notificationsService?.orderNotice(
      updated,
      'Shipping fee updated',
      `${reason}. Your new total is ${formatPHP(totalCentavos)}, paid on delivery.`,
    );
    return detail(updated);
  }

  /** Records a refund already issued in the gateway dashboard (no refund API in v1). */
  async function recordRefund(orderNumber, { amountCentavos, providerReference, reason }, ctx) {
    const { actor, context } = ctx;
    const current = await load(orderNumber);
    if (current.paymentStatus !== 'refund_pending') {
      throw ApiError.conflict(
        'INVALID_STATE_TRANSITION',
        'Only orders waiting for a refund can have one recorded',
      );
    }
    if (amountCentavos > current.totalCentavos) {
      throw ApiError.validation([
        { path: 'amountCentavos', message: 'A refund cannot be more than the order total' },
      ]);
    }
    const refund = { amountCentavos, providerReference, reason, actorId: actor.id, at: new Date() };
    const updated = await mongoose.connection.transaction(async (session) => {
      const order = await Order.findOneAndUpdate(
        { _id: current._id, paymentStatus: 'refund_pending' },
        {
          $set: { paymentStatus: 'refunded' },
          $push: {
            refunds: refund,
            statusHistory: historyEntry(current.status, 'refunded', actor, 'Refund issued'),
          },
        },
        { returnDocument: 'after', session, runValidators: true },
      ).lean();
      if (!order) throw changedMeanwhile();
      await auditLogs.record(
        {
          actor,
          action: 'order.refund_recorded',
          entityType: 'order',
          entityId: order._id,
          summary: `${order.orderNumber}: refund of ${formatPHP(amountCentavos)} recorded (${providerReference})`,
          changes: {
            before: { paymentStatus: 'refund_pending' },
            after: { paymentStatus: 'refunded', amountCentavos, providerReference },
          },
        },
        context,
        { session },
      );
      return order;
    });
    await notificationsService?.orderNotice(
      updated,
      'Refund issued',
      `${formatPHP(amountCentavos)} was refunded to your ${
        updated.paymentChannel === 'maya' ? 'Maya' : 'GCash'
      } account. It may take a few days to appear.`,
      'payment',
    );
    return detail(updated);
  }

  /** Internal note, never shown to the customer. */
  async function setNote(orderNumber, { adminNote }, { actor, context }) {
    const current = await load(orderNumber);
    const updated = await Order.findOneAndUpdate(
      { _id: current._id },
      { $set: { adminNote } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    await auditLogs.record(
      {
        actor,
        action: 'order.note_updated',
        entityType: 'order',
        entityId: updated._id,
        summary: `${updated.orderNumber}: internal note updated`,
      },
      context,
    );
    return detail(updated);
  }

  return { list, get, transition, cancel, changeShippingFee, recordRefund, setNote };
}
