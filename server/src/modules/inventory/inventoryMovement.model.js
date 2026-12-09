import mongoose from 'mongoose';

export const MOVEMENT_TYPES = Object.freeze([
  'initial',
  'restock',
  'adjustment',
  'order_placed',
  'order_cancelled',
  'return_received',
]);

// Append-only ledger of every stock change. Each movement is written in the
// same transaction as the stock change it describes.
const inventoryMovementSchema = new mongoose.Schema(
  {
    variantId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductVariant', required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    quantityDelta: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isSafeInteger(value) && value !== 0,
        message: 'quantityDelta must be a non-zero integer',
      },
    },
    stockAfter: { type: Number, required: true, min: 0 },
    referenceType: { type: String, enum: ['order', null], default: null },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    reason: { type: String, trim: true, maxlength: 300 },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // e.g. "order_cancelled:<orderId>:<variantId>", or "adjustment:<adminId>:<Idempotency-Key>"
    // for admin adjustments — a movement can be recorded once.
    dedupeKey: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: true },
);

// Movement history of one SKU (admin).
inventoryMovementSchema.index({ variantId: 1, createdAt: -1 });
// Store-wide history, newest first (admin inventory page; a type filter is applied while
// walking this index). The ledger only grows, so this avoids an in-memory sort.
inventoryMovementSchema.index({ createdAt: -1, _id: -1 });
// Movements belonging to one order.
inventoryMovementSchema.index(
  { referenceId: 1 },
  { partialFilterExpression: { referenceId: { $exists: true } } },
);
// An order-driven movement, or an admin adjustment with a given Idempotency-Key, can only
// be recorded once.
inventoryMovementSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } },
);

function rejectMutation() {
  throw new Error('inventoryMovements are append-only');
}
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  inventoryMovementSchema.pre(op, rejectMutation);
}

export const InventoryMovement =
  mongoose.models.InventoryMovement ?? mongoose.model('InventoryMovement', inventoryMovementSchema);
