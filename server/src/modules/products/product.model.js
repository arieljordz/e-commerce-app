import mongoose from 'mongoose';
import { SLUG_PATTERN } from '../categories/category.model.js';

export const PRODUCT_STATUSES = Object.freeze(['draft', 'active', 'archived']);
export const MAX_IMAGES = 10;
export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 20;

const centavos = {
  type: Number,
  min: 0,
  validate: {
    validator: (value) => value == null || Number.isSafeInteger(value),
    message: '{PATH} must be integer centavos',
  },
};

// Images are kept in display order; the first one is the cover.
const imageSchema = new mongoose.Schema(
  {
    publicId: { type: String, required: true, maxlength: 255 },
    url: { type: String, required: true, maxlength: 1000 },
    alt: { type: String, trim: true, maxlength: 150, default: '' },
  },
  { _id: true },
);

const optionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 30 },
    values: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 40 }],
      validate: (values) => values.length >= 1 && values.length <= MAX_OPTION_VALUES,
    },
  },
  { _id: false },
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 150 },
    slug: { type: String, required: true, trim: true, maxlength: 160, match: SLUG_PATTERN },
    description: { type: String, trim: true, maxlength: 5000, default: '' },
    categoryIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
      validate: (ids) => ids.length >= 1 && ids.length <= 5,
    },
    brand: { type: String, trim: true, maxlength: 60 },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 30 }],
      validate: (tags) => tags.length <= 20,
    },
    images: { type: [imageSchema], validate: (images) => images.length <= MAX_IMAGES },
    status: { type: String, enum: PRODUCT_STATUSES, default: 'draft', required: true },
    // Empty = simple product with a single variant whose optionKey is "default".
    options: { type: [optionSchema], validate: (options) => options.length <= MAX_OPTIONS },
    // Denormalized from active variants by the products service.
    priceMinCentavos: { ...centavos, default: null },
    priceMaxCentavos: { ...centavos, default: null },
    currency: { type: String, enum: ['PHP'], default: 'PHP' },
    ratingAverage: { type: Number, min: 0, max: 5, default: 0 },
    ratingCount: { type: Number, min: 0, default: 0 },
    publishedAt: { type: Date, default: null },
    // Optimistic concurrency for admin edits: PATCH must send the version it read.
    version: { type: Number, default: 0 },
  },
  { timestamps: true, strict: true },
);

// Product detail by slug; slug uniqueness.
productSchema.index({ slug: 1 }, { unique: true });
// Storefront listing filtered by category, newest first.
productSchema.index({ status: 1, categoryIds: 1, publishedAt: -1 });
// Storefront listing sorted by price (either direction).
productSchema.index({ status: 1, priceMinCentavos: 1 });
// Storefront search (ADR-014).
productSchema.index(
  { name: 'text', brand: 'text', tags: 'text' },
  { weights: { name: 10, brand: 5, tags: 3 }, name: 'product_text_search' },
);

export const Product = mongoose.models.Product ?? mongoose.model('Product', productSchema);
