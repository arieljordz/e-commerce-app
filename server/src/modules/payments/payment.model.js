import mongoose from 'mongoose';

export const PAYMENT_ATTEMPT_STATUSES = Object.freeze([
  'created',
  'pending',
  'paid',
  'failed',
  'expired',
  'cancelled',
]);
export const PAYMENT_CHANNELS = Object.freeze(['gcash', 'maya']);

const { ObjectId } = mongoose.Schema.Types;

// One attempt to pay an order online. Never holds card or wallet credentials,
// and never the full webhook payload.
const paymentSchema = new mongoose.Schema(
  {
    orderId: { type: ObjectId, ref: 'Order', required: true },
    // 1, 2, 3… per order: the count of the order's earlier attempts plus one. Unique per
    // order, so two concurrent "Pay now" requests cannot both open a checkout. Attempts
    // created before this field existed have none (they still count toward the next one).
    attemptNumber: {
      type: Number,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'attemptNumber must be an integer' },
    },
    provider: { type: String, required: true },
    channel: { type: String, enum: PAYMENT_CHANNELS, required: true },
    // Must equal the order total at creation; webhooks are checked against it.
    amountCentavos: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'amount must be integer centavos' },
    },
    currency: { type: String, enum: ['PHP'], default: 'PHP' },
    status: { type: String, enum: PAYMENT_ATTEMPT_STATUSES, required: true },
    providerPaymentId: { type: String },
    providerReference: { type: String, default: null },
    checkoutUrl: { type: String, default: null },
    expiresAt: { type: Date },
    paidAt: { type: Date },
    lastEventAt: { type: Date },
    failure: new mongoose.Schema(
      { code: String, message: { type: String, maxlength: 300 } },
      { _id: false },
    ),
  },
  { timestamps: true, strict: true },
);

// Webhook and reconciliation lookup.
paymentSchema.index(
  { provider: 1, providerPaymentId: 1 },
  { unique: true, partialFilterExpression: { providerPaymentId: { $exists: true } } },
);
// Attempts of an order, newest first.
paymentSchema.index({ orderId: 1, createdAt: -1 });
// One attempt per number per order: the race guard for opening a checkout.
paymentSchema.index(
  { orderId: 1, attemptNumber: 1 },
  { unique: true, partialFilterExpression: { attemptNumber: { $exists: true } } },
);

export const Payment = mongoose.model('Payment', paymentSchema);

export function toPaymentDto(payment) {
  if (!payment) return null;
  return {
    id: String(payment._id),
    channel: payment.channel,
    status: payment.status,
    amountCentavos: payment.amountCentavos,
    currency: payment.currency,
    // Only an open attempt has a usable checkout link.
    checkoutUrl: payment.status === 'pending' ? payment.checkoutUrl : null,
    paidAt: payment.paidAt ?? null,
    createdAt: payment.createdAt,
  };
}
