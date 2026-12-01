import mongoose from 'mongoose';

// One row per webhook delivery we accepted (valid signature). Deduplicates retries
// and keeps an audit trail without storing the payload (only its digest).
const paymentEventSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    eventType: { type: String, default: null },
    providerPaymentId: { type: String, default: null },
    receivedAt: { type: Date, required: true },
    processedAt: { type: Date },
    processingStatus: {
      type: String,
      enum: ['received', 'processed', 'ignored', 'failed'],
      default: 'received',
    },
    attempts: { type: Number, default: 0 },
    payloadDigest: { type: String, required: true },
    failureReason: { type: String, maxlength: 300 },
  },
  { strict: true },
);

// Deduplicate deliveries.
paymentEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });
// Retention: 400 days.
paymentEventSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

export const PaymentEvent = mongoose.model('PaymentEvent', paymentEventSchema, 'paymentEvents');
