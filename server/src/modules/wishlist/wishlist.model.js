import mongoose from 'mongoose';

export const MAX_WISHLIST_ITEMS = 100;

const wishlistSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Product-level wishlist; $addToSet keeps it free of duplicates.
    productIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
      validate: (ids) => ids.length <= MAX_WISHLIST_ITEMS,
    },
  },
  { timestamps: true, strict: true },
);

// One wishlist per customer; every read and write is by userId.
wishlistSchema.index({ userId: 1 }, { unique: true });

export const Wishlist = mongoose.models.Wishlist ?? mongoose.model('Wishlist', wishlistSchema);
