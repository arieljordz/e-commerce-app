import mongoose from 'mongoose';

export const REVIEW_STATUSES = Object.freeze(['pending', 'published', 'rejected']);

const { ObjectId } = mongoose.Schema.Types;

const reviewSchema = new mongoose.Schema(
  {
    productId: { type: ObjectId, ref: 'Product', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    orderId: { type: ObjectId, ref: 'Order', required: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: 'Rating must be a whole number' },
    },
    title: { type: String, trim: true, maxlength: 100, default: null },
    // Plain text; the client renders it as text, never as HTML.
    body: { type: String, trim: true, maxlength: 2000, default: null },
    status: { type: String, enum: REVIEW_STATUSES, default: 'pending', required: true },
    moderation: new mongoose.Schema(
      {
        actorId: { type: ObjectId, required: true },
        at: { type: Date, required: true },
        reason: { type: String, maxlength: 300, default: null },
      },
      { _id: false },
    ),
  },
  { timestamps: true, strict: true },
);

// One review per product per order.
reviewSchema.index({ orderId: 1, productId: 1 }, { unique: true });
// Published reviews on a product page, newest first.
reviewSchema.index({ productId: 1, status: 1, createdAt: -1 });
// Moderation queue, oldest first.
reviewSchema.index({ status: 1, createdAt: 1 });

export const Review = mongoose.model('Review', reviewSchema);

/** Public shape: the author is shown by first name only. */
export function toPublicReview(review, authorName) {
  return {
    id: String(review._id),
    rating: review.rating,
    title: review.title ?? null,
    body: review.body ?? null,
    authorName: firstName(authorName),
    createdAt: review.createdAt,
  };
}

export function firstName(name) {
  return (name ?? '').trim().split(/\s+/)[0] || 'Customer';
}
