import mongoose from 'mongoose';

export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 99;

// No prices are used from here: reading the cart always re-prices from the
// variant. `seenPriceCentavos` is only the price the customer last saw, kept
// to warn them when it changes.
const cartItemSchema = new mongoose.Schema(
  {
    variantId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductVariant', required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1, max: MAX_LINE_QUANTITY },
    seenPriceCentavos: { type: Number, min: 0 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const cartSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: {
      type: [cartItemSchema],
      default: [],
      validate: (items) => items.length <= MAX_CART_LINES,
    },
  },
  { timestamps: true, strict: true },
);

// One cart per customer; every cart read and write is by userId.
cartSchema.index({ userId: 1 }, { unique: true });

export const Cart = mongoose.models.Cart ?? mongoose.model('Cart', cartSchema);
