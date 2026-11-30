import { Product } from './product.model.js';
import { ProductVariant } from './productVariant.model.js';
import { Category } from '../categories/category.model.js';
import { toProductCard, toPublicProduct } from './products.dto.js';
import { ApiError } from '../../utils/ApiError.js';
import { pageMeta } from '../../utils/schemas.js';

const SORTS = {
  newest: { publishedAt: -1, _id: -1 },
  price_asc: { priceMinCentavos: 1, _id: 1 },
  price_desc: { priceMinCentavos: -1, _id: -1 },
  name: { name: 1, _id: 1 },
};

/** Storefront reads. Only active products and their active variants are visible. */
export function createCatalogService({ categoriesService }) {
  async function activeVariantsByProduct(productIds) {
    const variants = await ProductVariant.find({ productId: { $in: productIds }, isActive: true })
      .select('productId priceCentavos compareAtPriceCentavos stockOnHand')
      .lean();
    const grouped = new Map();
    for (const variant of variants) {
      const key = String(variant.productId);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(variant);
    }
    return grouped;
  }

  async function listProducts({ q, category, minPrice, maxPrice, sort, page, limit }) {
    const filter = { status: 'active' };

    if (category) {
      const node = await categoriesService.findPublicBySlug(category);
      if (!node) return { data: [], meta: pageMeta({ page, limit }, 0) };
      // A parent category includes its subcategories.
      filter.categoryIds = { $in: [node.id, ...(node.children ?? []).map((c) => c.id)] };
    }
    // Price ranges overlap the requested range (a product from ₱100–₱500 matches ₱400–₱1000).
    if (minPrice != null) filter.priceMaxCentavos = { $gte: minPrice * 100 };
    if (maxPrice != null) filter.priceMinCentavos = { $lte: maxPrice * 100 };

    let order;
    let projection;
    if (q) {
      filter.$text = { $search: q };
      projection = { score: { $meta: 'textScore' } };
    }
    const effectiveSort = sort ?? (q ? 'relevance' : 'newest');
    if (effectiveSort === 'relevance') {
      order = q ? { score: { $meta: 'textScore' }, _id: -1 } : SORTS.newest;
    } else {
      order = SORTS[effectiveSort];
    }

    const [products, total] = await Promise.all([
      Product.find(filter, projection)
        .sort(order)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter),
    ]);
    // Availability is computed for this page only.
    const variants = await activeVariantsByProduct(products.map((p) => p._id));
    return {
      data: products.map((p) => toProductCard(p, variants.get(String(p._id)))),
      meta: pageMeta({ page, limit }, total),
    };
  }

  async function getProduct(slug) {
    const product = await Product.findOne({ slug, status: 'active' }).lean();
    if (!product) throw ApiError.notFound('Product not found');
    const [variants, categories] = await Promise.all([
      ProductVariant.find({ productId: product._id, isActive: true })
        .sort({ createdAt: 1, _id: 1 })
        .lean(),
      Category.find({ _id: { $in: product.categoryIds }, isActive: true })
        .select('name slug')
        .lean(),
    ]);
    return toPublicProduct(product, variants, categories);
  }

  return { listProducts, getProduct };
}
