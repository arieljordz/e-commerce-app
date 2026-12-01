import mongoose from 'mongoose';
import { CUSTOMER_CANCELLABLE, Order } from './order.model.js';
import { toCustomerOrder, toOrderSummary } from './orders.dto.js';
import { toPaymentDto } from '../payments/payment.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { pageMeta } from '../../utils/schemas.js';

/** A customer's own orders. Every lookup is scoped by userId (others' orders are 404). */
export function createOrdersService({
  inventoryService,
  paymentsService,
  vouchersService,
  reviewsService,
}) {
  async function list(userId, { page, limit }) {
    const [orders, total] = await Promise.all([
      Order.find({ userId })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(
          'orderNumber status paymentStatus paymentMethod totalCentavos currency items placedAt',
        )
        .lean(),
      Order.countDocuments({ userId }),
    ]);
    return { data: orders.map(toOrderSummary), meta: pageMeta({ page, limit }, total) };
  }

  async function get(userId, orderNumber) {
    const order = await Order.findOne({ userId, orderNumber }).lean();
    if (!order) throw ApiError.notFound('Order not found');
    const payment =
      order.paymentMethod === 'online' ? await paymentsService?.latestAttempt(order._id) : null;
    // Delivered orders: which products the customer has reviewed (one review per product per order).
    const reviews =
      order.status === 'delivered' && reviewsService
        ? await reviewsService.forOrder(order._id)
        : [];
    return {
      ...toCustomerOrder(order),
      payment: toPaymentDto(payment),
      canReview: order.status === 'delivered',
      reviews,
    };
  }

  /**
   * Customer cancellation, allowed before the store starts processing.
   * The status change is a conditional update on the current status, so it
   * cannot race an admin moving the order forward; stock comes back once.
   */
  async function cancelByCustomer(userId, orderNumber, { reason }) {
    const order = await mongoose.connection.transaction(async (session) => {
      const current = await Order.findOne({ userId, orderNumber }).session(session).lean();
      if (!current) throw ApiError.notFound('Order not found');
      const notCancellable = ApiError.conflict(
        'INVALID_STATE_TRANSITION',
        'This order can no longer be cancelled. Contact the store for help.',
      );
      if (!CUSTOMER_CANCELLABLE.includes(current.status)) throw notCancellable;

      const now = new Date();
      // An unpaid online order's payment expires with it (Phase 5); COD stays unpaid.
      const paymentStatus = ['pending', 'failed'].includes(current.paymentStatus)
        ? 'expired'
        : current.paymentStatus;
      const updated = await Order.findOneAndUpdate(
        { _id: current._id, status: current.status },
        {
          $set: {
            status: 'cancelled',
            paymentStatus,
            cancellation: {
              at: now,
              actorType: 'customer',
              actorId: userId,
              reason: reason ?? null,
            },
          },
          $push: {
            statusHistory: {
              status: 'cancelled',
              paymentStatus,
              at: now,
              actorType: 'customer',
              actorId: userId,
              note: reason ?? null,
            },
          },
        },
        { returnDocument: 'after', session, runValidators: true },
      ).lean();
      // The status moved on between the read and the update (e.g. an admin started processing).
      if (!updated) throw notCancellable;

      await inventoryService.returnForOrder(
        {
          orderId: updated._id,
          orderNumber: updated.orderNumber,
          items: updated.items,
          type: 'order_cancelled',
          actorId: null,
        },
        { session },
      );
      await vouchersService?.release(updated, { session });
      return updated;
    });
    if (order.paymentMethod === 'online') await paymentsService?.closeAttempts(order._id);
    return toCustomerOrder(order);
  }

  return { list, get, cancelByCustomer };
}
