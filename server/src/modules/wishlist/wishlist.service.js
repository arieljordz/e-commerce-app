import { Wishlist, MAX_WISHLIST_ITEMS } from './wishlist.model.js';
import { Product } from '../products/product.model.js';
import { ProductVariant } from '../products/productVariant.model.js';
import { toProductCard } from '../products/products.dto.js';
import { ApiError } from '../../utils/ApiError.js';

/** Product-level wishlist. Only active products are shown. */
export function createWishlistService() {
  async function get(userId) {
    const wishlist = await Wishlist.findOne({ userId }).lean();
    const ids = wishlist?.productIds ?? [];
    if (!ids.length) return [];
    const [products, variants] = await Promise.all([
      Product.find({ _id: { $in: ids }, status: 'active' }).lean(),
      ProductVariant.find({ productId: { $in: ids }, isActive: true })
        .select('productId priceCentavos compareAtPriceCentavos stockOnHand')
        .lean(),
    ]);
    const byId = new Map(products.map((p) => [String(p._id), p]));
    // Most recently added first.
    return [...ids]
      .reverse()
      .map((id) => byId.get(String(id)))
      .filter(Boolean)
      .map((product) =>
        toProductCard(
          product,
          variants.filter((v) => String(v.productId) === String(product._id)),
        ),
      );
  }

  /** Idempotent: adding a product twice keeps one entry. */
  async function add(userId, productId) {
    if (!(await Product.exists({ _id: productId, status: 'active' }))) {
      throw ApiError.notFound('Product not found');
    }
    await Wishlist.updateOne(
      { userId },
      { $setOnInsert: { productIds: [] } },
      { upsert: true },
    ).catch((err) => {
      if (err.code !== 11000) throw err;
    });
    const result = await Wishlist.updateOne(
      {
        userId,
        $or: [
          { productIds: productId },
          { [`productIds.${MAX_WISHLIST_ITEMS - 1}`]: { $exists: false } },
        ],
      },
      { $addToSet: { productIds: productId } },
    );
    if (!result.matchedCount) {
      throw ApiError.conflict(
        'WISHLIST_FULL',
        `A wishlist can hold up to ${MAX_WISHLIST_ITEMS} products`,
      );
    }
  }

  async function remove(userId, productId) {
    await Wishlist.updateOne({ userId }, { $pull: { productIds: productId } });
  }

  return { get, add, remove };
}
