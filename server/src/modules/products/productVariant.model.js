import mongoose from 'mongoose';

export const SKU_PATTERN = /^[A-Z0-9-]{3,40}$/;
export const DEFAULT_OPTION_KEY = 'default';

const centavos = {
  type: Number,
  min: 0,
  validate: {
    validator: (value) => value == null || Number.isSafeInteger(value),
    message: '{PATH} must be integer centavos',
  },
};

const productVariantSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true, trim: true, uppercase: true, match: SKU_PATTERN },
    optionValues: {
      type: [
        new mongoose.Schema(
          {
            name: { type: String, required: true, maxlength: 30 },
            value: { type: String, required: true, maxlength: 40 },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // e.g. "color=red|size=m"; "default" for simple products.
    optionKey: { type: String, required: true, maxlength: 400 },
    priceCentavos: { ...centavos, required: true, min: 1 },
    compareAtPriceCentavos: { ...centavos, default: null },
    currency: { type: String, enum: ['PHP'], default: 'PHP' },
    // Changed only by the inventory service, always with a movement record.
    stockOnHand: {
      type: Number,
      min: 0,
      default: 0,
      validate: { validator: Number.isSafeInteger, message: 'stockOnHand must be an integer' },
    },
    lowStockThreshold: { type: Number, min: 0, max: 100_000, default: 5 },
    isActive: { type: Boolean, default: true },
    // Set when the first order includes this variant; locks sku and optionValues.
    hasBeenOrdered: { type: Boolean, default: false },
  },
  { timestamps: true, strict: true },
);

// SKU uniqueness and admin lookup by SKU.
productVariantSchema.index({ sku: 1 }, { unique: true });
// One variant per option combination; also serves "all variants of a product".
productVariantSchema.index({ productId: 1, optionKey: 1 }, { unique: true });

export const ProductVariant =
  mongoose.models.ProductVariant ?? mongoose.model('ProductVariant', productVariantSchema);

/** Normalized, order-independent key for a set of option values. */
export function toOptionKey(optionValues) {
  if (!optionValues.length) return DEFAULT_OPTION_KEY;
  return optionValues
    .map(({ name, value }) => `${name.trim().toLowerCase()}=${value.trim().toLowerCase()}`)
    .sort()
    .join('|');
}
