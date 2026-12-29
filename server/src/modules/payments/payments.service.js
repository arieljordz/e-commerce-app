import mongoose from 'mongoose';
import { Payment, toPaymentDto } from './payment.model.js';
import { PaymentEvent } from './paymentEvent.model.js';
import { Order } from '../orders/order.model.js';
import { orderConfirmationEmail } from '../../integrations/email/templates.js';
import { ApiError } from '../../utils/ApiError.js';
import { sha256 } from '../../utils/crypto.js';

const OPEN_ATTEMPT = ['created', 'pending', 'failed'];
// An attempt still "created" this long after it began is treated as abandoned (the server
// stopped mid gateway call); well past the gateway adapters' own request timeout.
const OPENING_STALE_MS = 60_000;

const attemptInProgress = () =>
  ApiError.conflict(
    'PAYMENT_ATTEMPT_IN_PROGRESS',
    'The payment page is already being opened. Please wait a moment.',
  );

const history = (status, paymentStatus, note) => ({
  status,
  paymentStatus,
  at: new Date(),
  actorType: 'system',
  actorId: null,
  note,
});

/**
 * Online payments (ARCHITECTURE §7). The order lifecycle never depends on a
 * gateway's own status names: the provider adapter normalizes them, and every
 * state change here is a forward-only conditional update, so webhooks, the
 * expiry job and customer actions can race safely.
 */
export function createPaymentsService({
  provider,
  inventoryService,
  vouchersService,
  notificationsService,
  emailService,
  logger,
  appUrl,
}) {
  const adminOrderLink = (orderNumber) => `/admin/orders/${orderNumber}`;
  const providerKey = provider?.key ?? null;

  function requireProvider() {
    if (!provider) {
      throw ApiError.conflict('PAYMENT_METHOD_UNAVAILABLE', 'Online payment is not available');
    }
    return provider;
  }

  async function latestAttempt(orderId) {
    return Payment.findOne({ orderId }).sort({ createdAt: -1 }).lean();
  }

  /**
   * Opens the first gateway checkout for a newly placed order. Called after
   * the order transaction commits; a gateway failure leaves the order waiting
   * (the customer can retry until the hold ends) and never marks anything paid.
   * Always attempt 1: if a "Pay now" already took it, that attempt is returned.
   */
  async function startAttempt(order) {
    return (await openAttempt(order, 1)).payment;
  }

  /**
   * Creates attempt `attemptNumber` and opens its checkout. The unique
   * { orderId, attemptNumber } index lets one request through per number; any other
   * gets `raceLost` and the winner's attempt, and the gateway is not called again.
   * The number must come from the same read that decided a new attempt is allowed:
   * counting again here would include an attempt created since, and skip past it.
   */
  async function openAttempt(order, attemptNumber) {
    const gateway = requireProvider();
    let payment;
    try {
      payment = await Payment.create({
        orderId: order._id,
        attemptNumber,
        provider: gateway.key,
        channel: order.paymentChannel,
        amountCentavos: order.totalCentavos,
        currency: order.currency,
        status: 'created',
        expiresAt: order.paymentDueAt,
      });
    } catch (err) {
      if (err?.code !== 11000) throw err;
      const winner = await Payment.findOne({ orderId: order._id, attemptNumber }).lean();
      if (!winner) throw err;
      return { payment: toPaymentDto(winner), raceLost: true };
    }
    const returnUrl = `${appUrl}/account/orders/${order.orderNumber}`;
    try {
      const { providerPaymentId, checkoutUrl } = await gateway.createCheckout({
        order,
        payment,
        channel: order.paymentChannel,
        successUrl: `${returnUrl}?payment=return`,
        cancelUrl: `${returnUrl}?payment=cancelled`,
      });
      const opened = await Payment.findOneAndUpdate(
        { _id: payment._id, status: 'created' },
        { $set: { status: 'pending', providerPaymentId, checkoutUrl } },
        { returnDocument: 'after' },
      ).lean();
      await Order.updateOne(
        { _id: order._id, status: 'pending_payment', paymentStatus: 'failed' },
        { $set: { paymentStatus: 'pending' } },
      );
      return { payment: toPaymentDto(opened), raceLost: false };
    } catch (err) {
      logger?.error(
        { err: { name: err.name, message: err.message }, orderNumber: order.orderNumber },
        'Could not open a payment checkout',
      );
      await Payment.updateOne(
        { _id: payment._id, status: 'created' },
        {
          $set: {
            status: 'failed',
            failure: {
              code: 'PROVIDER_ERROR',
              message: 'The payment provider could not be reached',
            },
          },
        },
      );
      await Order.updateOne(
        { _id: order._id, status: 'pending_payment', paymentStatus: 'pending' },
        { $set: { paymentStatus: 'failed' } },
      );
      return {
        payment: toPaymentDto(await Payment.findById(payment._id).lean()),
        raceLost: false,
      };
    }
  }

  /**
   * Customer "Pay now" / retry: reuses an open checkout, answers 409
   * PAYMENT_ATTEMPT_IN_PROGRESS while another request is opening one, otherwise
   * opens a new one.
   */
  async function retryAttempt(userId, orderNumber) {
    requireProvider();
    const order = await Order.findOne({ userId, orderNumber }).lean();
    if (!order) throw ApiError.notFound('Order not found');
    if (order.status !== 'pending_payment' || order.paymentMethod !== 'online') {
      throw ApiError.conflict('INVALID_STATE_TRANSITION', 'This order is not awaiting payment');
    }
    if (order.paymentDueAt <= new Date()) {
      throw ApiError.conflict(
        'PAYMENT_WINDOW_CLOSED',
        'The time to pay for this order has ended. It will be cancelled shortly.',
      );
    }
    // One read decides both whether a new attempt is allowed and its number (see
    // openAttempt). Attempts made before numbering existed still count.
    const attempts = await Payment.find({ orderId: order._id }).sort({ createdAt: -1 }).lean();
    const latest = attempts[0];
    if (latest?.status === 'pending' && latest.checkoutUrl) return toPaymentDto(latest);
    // Another request is still opening a checkout: never open a second one.
    if (
      latest?.status === 'created' &&
      Date.now() - new Date(latest.createdAt).getTime() < OPENING_STALE_MS
    ) {
      throw attemptInProgress();
    }
    const { payment, raceLost } = await openAttempt(order, attempts.length + 1);
    // Lost the attempt number to a simultaneous request whose gateway call has not finished.
    if (raceLost && payment.status === 'created') throw attemptInProgress();
    if (payment.status !== 'pending') {
      throw new ApiError(
        502,
        'PAYMENT_PROVIDER_UNAVAILABLE',
        'The payment page could not be opened. Please try again in a moment.',
      );
    }
    return payment;
  }

  async function sendConfirmation(order) {
    try {
      await emailService.send(orderConfirmationEmail({ order, appUrl }));
    } catch (err) {
      logger?.error({ err, orderNumber: order.orderNumber }, 'Order confirmation email failed');
    }
  }

  /**
   * A verified payment. Applied once: the attempt moves to paid only if it was not
   * already; the order moves pending_payment → placed only if it is still waiting.
   * A payment that lands after the order was cancelled or expired becomes a
   * refund for the admin to issue (stock is not taken again).
   */
  async function applyPaid(payment, { providerReference }) {
    let confirmedOrder = null;
    let alert = null;
    await mongoose.connection.transaction(async (session) => {
      const updated = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $ne: 'paid' } },
        {
          $set: {
            status: 'paid',
            paidAt: new Date(),
            lastEventAt: new Date(),
            providerReference: providerReference ?? null,
          },
        },
        { returnDocument: 'after', session },
      );
      if (!updated) return; // already applied

      const order = await Order.findOneAndUpdate(
        { _id: payment.orderId, status: 'pending_payment' },
        {
          $set: { status: 'placed', paymentStatus: 'paid' },
          $push: { statusHistory: history('placed', 'paid', 'Payment received') },
        },
        { returnDocument: 'after', session },
      ).lean();
      if (order) {
        confirmedOrder = order;
        return;
      }

      const current = await Order.findById(payment.orderId).session(session).lean();
      if (!current) return;
      if (current.paymentStatus === 'paid') {
        // A second attempt was also paid: the order is fine, this money goes back.
        logger?.warn(
          { orderNumber: current.orderNumber, paymentId: String(payment._id) },
          'Duplicate online payment for an already paid order: refund it manually',
        );
        alert = {
          title: `Duplicate payment on ${current.orderNumber}`,
          body: 'A second online payment arrived for an order that is already paid. Refund it in the gateway dashboard.',
          link: adminOrderLink(current.orderNumber),
          related: { type: 'order', id: current._id },
        };
        return;
      }
      await Order.updateOne(
        { _id: current._id, paymentStatus: { $in: ['pending', 'failed', 'expired'] } },
        {
          $set: { paymentStatus: 'refund_pending' },
          $push: {
            statusHistory: history(
              current.status,
              'refund_pending',
              'Payment arrived after the order was cancelled; it will be refunded',
            ),
          },
        },
        { session },
      );
      logger?.warn(
        { orderNumber: current.orderNumber },
        'Late payment on a cancelled order: refund pending',
      );
      alert = {
        title: `Late payment on ${current.orderNumber}`,
        body: 'Payment arrived after the order was cancelled. Refund it in the gateway dashboard, then record the refund.',
        link: adminOrderLink(current.orderNumber),
        related: { type: 'order', id: current._id },
      };
    });
    if (confirmedOrder) {
      await sendConfirmation(confirmedOrder);
      await notificationsService?.orderNotice(
        confirmedOrder,
        'Payment received',
        'Your order is confirmed and will be prepared soon.',
        'payment',
      );
    }
    if (alert) await notificationsService?.notifyAdmins(alert);
  }

  async function applyFailed(payment) {
    const updated = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $in: ['created', 'pending'] } },
      {
        $set: {
          status: 'failed',
          lastEventAt: new Date(),
          failure: { code: 'PAYMENT_FAILED', message: 'The payment was not completed' },
        },
      },
    );
    if (updated) {
      await Order.updateOne(
        { _id: payment.orderId, status: 'pending_payment', paymentStatus: 'pending' },
        { $set: { paymentStatus: 'failed' } },
      );
    }
  }

  /**
   * POST /payments/webhooks/:provider. Returns the HTTP status to answer with:
   * 401 bad signature (nothing stored); 200 processed, duplicate, ignored or a bad
   * event we will never be able to apply; errors propagate as 500 so the gateway retries.
   */
  async function handleWebhook(key, { rawBody, headers }) {
    if (!provider || key !== providerKey) throw ApiError.notFound('Unknown payment provider');
    if (!Buffer.isBuffer(rawBody) || !provider.verifyWebhook({ rawBody, headers })) {
      return { status: 401 };
    }
    let event;
    try {
      event = provider.parseWebhook({ rawBody });
    } catch {
      return { status: 200, note: 'unparseable' };
    }
    if (!event.eventId) return { status: 200, note: 'no event id' };

    const row = await PaymentEvent.findOneAndUpdate(
      { provider: key, eventId: event.eventId },
      {
        $setOnInsert: {
          eventType: event.type,
          providerPaymentId: event.providerPaymentId,
          receivedAt: new Date(),
          payloadDigest: sha256(rawBody),
        },
        $inc: { attempts: 1 },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (['processed', 'ignored'].includes(row.processingStatus)) {
      return { status: 200, note: 'duplicate' };
    }

    const finish = (processingStatus, failureReason) =>
      PaymentEvent.updateOne(
        { _id: row._id },
        { $set: { processingStatus, processedAt: new Date(), failureReason } },
      );

    if (event.outcome === 'ignored') {
      await finish('ignored');
      return { status: 200 };
    }
    const payment = await Payment.findOne({
      provider: key,
      providerPaymentId: event.providerPaymentId,
    }).lean();
    if (!payment) {
      await finish('failed', 'Unknown payment');
      logger?.warn({ provider: key, eventId: event.eventId }, 'Webhook for an unknown payment');
      return { status: 200 };
    }

    if (event.outcome === 'paid') {
      if (event.amountCentavos !== payment.amountCentavos || event.currency !== payment.currency) {
        await finish('failed', 'Amount or currency does not match the payment');
        logger?.error(
          { provider: key, eventId: event.eventId, paymentId: String(payment._id) },
          'Webhook amount mismatch: not applied, needs admin review',
        );
        await notificationsService?.notifyAdmins({
          title: 'Payment amount mismatch',
          body: `A ${key} payment event did not match the order amount and was not applied (event ${event.eventId}). Check it in the gateway dashboard.`,
          related: { type: 'payment', id: payment._id },
        });
        return { status: 200 };
      }
      await applyPaid(payment, event);
    } else if (event.outcome === 'failed') {
      await applyFailed(payment);
    }
    await finish('processed');
    return { status: 200 };
  }

  /** After a customer cancels: close open attempts so they cannot be paid. */
  async function closeAttempts(orderId) {
    const open = await Payment.find({ orderId, status: { $in: OPEN_ATTEMPT } }).lean();
    if (!open.length) return;
    await Payment.updateMany(
      { orderId, status: { $in: OPEN_ATTEMPT } },
      { $set: { status: 'cancelled' } },
    );
    await expireAtGateway(open);
  }

  async function expireAtGateway(attempts) {
    for (const attempt of attempts) {
      if (!attempt.providerPaymentId || !provider) continue;
      try {
        await provider.expireCheckout({ providerPaymentId: attempt.providerPaymentId });
      } catch (err) {
        // Already paid/pending at the gateway, or unreachable: a late payment is still handled.
        logger?.warn({ err: { message: err.message } }, 'Could not expire a gateway checkout');
      }
    }
  }

  /**
   * Expiry job: online orders still unpaid after their hold. Each one is first
   * reconciled with the gateway (a paid status is applied as if the webhook had
   * arrived); otherwise it is cancelled with a conditional update and restocked once.
   */
  async function expireDueOrders({ now = new Date(), limit = 50 } = {}) {
    const due = await Order.find({ status: 'pending_payment', paymentDueAt: { $lte: now } })
      .sort({ paymentDueAt: 1 })
      .limit(limit)
      .lean();
    let expired = 0;
    for (const order of due) {
      const attempts = await Payment.find({ orderId: order._id }).lean();
      let paid = false;
      for (const attempt of attempts.filter((a) => a.status === 'pending' && a.providerPaymentId)) {
        if (!provider || attempt.provider !== providerKey) continue;
        try {
          const status = await provider.getPaymentStatus({
            providerPaymentId: attempt.providerPaymentId,
          });
          if (
            status.status === 'paid' &&
            status.amountCentavos === attempt.amountCentavos &&
            status.currency === attempt.currency
          ) {
            await applyPaid(attempt, status);
            paid = true;
            break;
          }
        } catch (err) {
          // Can't confirm with the gateway: wait for the next run rather than cancel blindly.
          logger?.warn(
            { err: { message: err.message }, orderNumber: order.orderNumber },
            'Payment status check failed; will retry',
          );
          paid = true;
          break;
        }
      }
      if (paid) continue;

      const cancelled = await mongoose.connection.transaction(async (session) => {
        const updated = await Order.findOneAndUpdate(
          { _id: order._id, status: 'pending_payment' },
          {
            $set: {
              status: 'cancelled',
              paymentStatus: 'expired',
              cancellation: {
                at: new Date(),
                actorType: 'system',
                reason: 'Payment was not received in time',
              },
            },
            $push: {
              statusHistory: history('cancelled', 'expired', 'Payment was not received in time'),
            },
          },
          { returnDocument: 'after', session },
        ).lean();
        if (!updated) return false;
        await inventoryService.returnForOrder(
          {
            orderId: updated._id,
            orderNumber: updated.orderNumber,
            items: updated.items,
            type: 'order_cancelled',
          },
          { session },
        );
        await vouchersService?.release(updated, { session });
        await Payment.updateMany(
          { orderId: updated._id, status: { $in: OPEN_ATTEMPT } },
          { $set: { status: 'expired' } },
          { session },
        );
        return true;
      });
      if (cancelled) {
        expired += 1;
        await expireAtGateway(attempts.filter((a) => OPEN_ATTEMPT.includes(a.status)));
        await notificationsService?.orderNotice(
          order,
          'Order cancelled',
          'We did not receive your payment in time, so the order was cancelled.',
        );
      }
    }
    return { checked: due.length, expired };
  }

  return {
    providerKey,
    latestAttempt,
    startAttempt,
    retryAttempt,
    handleWebhook,
    closeAttempts,
    expireDueOrders,
  };
}
