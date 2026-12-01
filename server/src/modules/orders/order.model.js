import mongoose from 'mongoose';

export const ORDER_STATUSES = Object.freeze([
  'pending_payment',
  'placed',
  'processing',
  'packed',
  'shipped',
  'delivered',
  'delivery_failed',
  'returned',
  'cancelled',
]);
export const PAYMENT_STATUSES = Object.freeze([
  // COD
  'unpaid',
  'collected',
  'failed_collection',
  // Online (Phase 5)
  'pending',
  'paid',
  'failed',
  'expired',
  'refund_pending',
  'refunded',
]);
export const PAYMENT_METHODS = Object.freeze(['cod', 'online']);
// Statuses a customer may cancel from (ARCHITECTURE §6.3).
export const CUSTOMER_CANCELLABLE = Object.freeze(['pending_payment', 'placed']);
// Statuses an admin may cancel from.
export const ADMIN_CANCELLABLE = Object.freeze([
  'pending_payment',
  'placed',
  'processing',
  'packed',
]);
// Statuses in which the shipping fee of an unpaid COD order may still change.
export const SHIPPING_FEE_EDITABLE = Object.freeze(['placed', 'processing', 'packed']);
export const MAX_ORDER_LINES = 50;

const { ObjectId } = mongoose.Schema.Types;
const centavos = {
  type: Number,
  required: true,
  min: 0,
  validate: { validator: Number.isSafeInteger, message: '{PATH} must be integer centavos' },
};
const sub = (definition) => new mongoose.Schema(definition, { _id: false });

// Snapshot of what was bought, fixed at placement. Never rebuilt from the catalogue.
const orderItemSchema = sub({
  productId: { type: ObjectId, required: true },
  variantId: { type: ObjectId, required: true },
  sku: { type: String, required: true },
  productName: { type: String, required: true },
  variantLabel: { type: String, default: null },
  selectedOptions: { type: [sub({ name: String, value: String })], default: [] },
  imageUrl: { type: String, default: null },
  unitPriceCentavos: { ...centavos, min: 1 },
  compareAtPriceCentavos: { type: Number, default: null },
  quantity: { type: Number, required: true, min: 1, max: 99 },
  lineTotalCentavos: centavos,
});

const addressSnapshotSchema = sub({
  recipientName: { type: String, required: true },
  phone: { type: String, required: true },
  line1: { type: String, required: true },
  line2: { type: String, default: null },
  barangay: { type: String, required: true },
  city: { type: String, required: true },
  province: { type: String, required: true },
  region: { type: String, required: true },
  postalCode: { type: String, required: true },
  countryCode: { type: String, required: true },
});

const historySchema = sub({
  status: { type: String, enum: ORDER_STATUSES, required: true },
  paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true },
  at: { type: Date, required: true },
  actorType: { type: String, enum: ['customer', 'admin', 'system'], required: true },
  actorId: { type: ObjectId, default: null },
  note: { type: String, maxlength: 500, default: null },
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    customerSnapshot: sub({
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, default: null },
    }),
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (items) => items.length >= 1 && items.length <= MAX_ORDER_LINES,
        message: `An order has 1–${MAX_ORDER_LINES} lines`,
      },
    },
    currency: { type: String, enum: ['PHP'], default: 'PHP' },
    subtotalCentavos: centavos,
    discountCentavos: { ...centavos, default: 0 },
    shippingFeeCentavos: centavos,
    totalCentavos: centavos,
    shippingAddressSnapshot: { type: addressSnapshotSchema, required: true },
    // Voucher applied at placement (one per order).
    voucherSnapshot: {
      type: sub({
        voucherId: { type: ObjectId, required: true },
        code: { type: String, required: true },
        type: { type: String, enum: ['fixed', 'percentage'], required: true },
        amountCentavos: { type: Number, default: null },
        percentBasisPoints: { type: Number, default: null },
        maxDiscountCentavos: { type: Number, default: null },
        discountCentavos: centavos,
      }),
      default: undefined,
    },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentChannel: { type: String, enum: ['gcash', 'maya', null], default: null },
    status: { type: String, enum: ORDER_STATUSES, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true },
    paymentDueAt: { type: Date },
    statusHistory: { type: [historySchema], default: [] },
    shipment: sub({
      courierName: String,
      trackingReference: String,
      shippedAt: Date,
      deliveredAt: Date,
    }),
    // Admin changes to the shipping fee of an unpaid COD order (BUSINESS_RULES).
    shippingFeeAdjustments: {
      type: [
        sub({
          fromCentavos: centavos,
          toCentavos: centavos,
          reason: { type: String, maxlength: 300, required: true },
          actorId: { type: ObjectId, required: true },
          at: { type: Date, required: true },
        }),
      ],
      default: undefined,
    },
    // COD: cash the rider collected, confirmed by an admin on delivery.
    codCollection: {
      type: sub({
        amountCentavos: centavos,
        collectedAt: { type: Date, required: true },
        actorId: { type: ObjectId, required: true },
      }),
      default: undefined,
    },
    // Manual refunds issued in the gateway dashboard and recorded here.
    refunds: {
      type: [
        sub({
          amountCentavos: { ...centavos, min: 1 },
          providerReference: { type: String, maxlength: 100, required: true },
          reason: { type: String, maxlength: 300, required: true },
          actorId: { type: ObjectId, required: true },
          at: { type: Date, required: true },
        }),
      ],
      default: undefined,
    },
    cancellation: sub({
      at: Date,
      actorType: { type: String, enum: ['customer', 'admin', 'system'] },
      actorId: ObjectId,
      reason: { type: String, maxlength: 500 },
    }),
    customerNote: { type: String, trim: true, maxlength: 500, default: null },
    adminNote: { type: String, maxlength: 2000, default: null },
    idempotencyKey: { type: String },
    idempotencyRequestHash: { type: String },
    placedAt: { type: Date, required: true },
  },
  { timestamps: true, strict: true },
);

orderSchema.pre('validate', function checkTotals() {
  const subtotal = this.items.reduce((total, item) => total + item.lineTotalCentavos, 0);
  if (subtotal !== this.subtotalCentavos) {
    this.invalidate('subtotalCentavos', 'Subtotal must equal the sum of the lines');
  }
  if (this.discountCentavos > this.subtotalCentavos) {
    this.invalidate('discountCentavos', 'Discount cannot exceed the subtotal');
  }
  const expected = this.subtotalCentavos - this.discountCentavos + this.shippingFeeCentavos;
  if (this.totalCentavos !== expected) {
    this.invalidate('totalCentavos', 'Total must be subtotal − discount + shipping');
  }
});

// Detail lookup (customer and admin).
orderSchema.index({ orderNumber: 1 }, { unique: true });
// A customer's order history, newest first.
orderSchema.index({ userId: 1, createdAt: -1 });
// Idempotent placement: one order per customer per Idempotency-Key.
orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $exists: true } } },
);
// Admin queue filtered by status (Phase 6).
orderSchema.index({ status: 1, createdAt: -1 });
// Admin queue: all orders newest first (no status filter), and the dashboard's date ranges.
orderSchema.index({ createdAt: -1 });
// Admin search by customer email.
orderSchema.index({ 'customerSnapshot.email': 1, createdAt: -1 });
// Unpaid online orders past their hold (Phase 5 expiry job).
orderSchema.index({ paymentDueAt: 1 }, { partialFilterExpression: { status: 'pending_payment' } });

export const Order = mongoose.model('Order', orderSchema);
