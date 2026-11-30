import mongoose from 'mongoose';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Two levels at most: a category's parent must itself be top-level
// (enforced by the categories service, which can see the parent).
const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    slug: { type: String, required: true, trim: true, maxlength: 80, match: SLUG_PATTERN },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0, min: -1000, max: 1000, validate: Number.isInteger },
  },
  { timestamps: true, strict: true },
);

// Category pages and slug uniqueness. The collection is small; the tree is
// loaded whole (and cached), so no other index is needed.
categorySchema.index({ slug: 1 }, { unique: true });

export const Category = mongoose.models.Category ?? mongoose.model('Category', categorySchema);

export function toCategoryDto(category) {
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description ?? '',
    parentId: category.parentId ? String(category.parentId) : null,
    isActive: category.isActive,
    sortOrder: category.sortOrder,
  };
}
