import { Cart, MAX_CART_LINES, MAX_LINE_QUANTITY } from './cart.model.js';
import { ProductVariant } from '../products/productVariant.model.js';
import { Product } from '../products/product.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { multiplyCentavos, sumCentavos } from '../../utils/money.js';

/** Stock a customer may put in the cart for this variant (0 when it cannot be bought). */
function purchasable(variant, product) {
  if (!variant || !variant.isActive || !product || product.status !== 'active') return 0;
  return Math.min(variant.stockOnHand, MAX_LINE_QUANTITY);
}

async function loadCatalog(variantIds) {
  const variants = await ProductVariant.find({ _id: { $in: variantIds } }).lean();
  const products = await Product.find({ _id: { $in: variants.map((v) => v.productId) } })
    .select('name slug status images')
    .lean();
  return {
    variants: new Map(variants.map((v) => [String(v._id), v])),
    products: new Map(products.map((p) => [String(p._id), p])),
  };
}

function emptyCart() {
  return { items: [], itemCount: 0, subtotalCentavos: 0, currency: 'PHP', warnings: [] };
}

/**
 * Customer carts. Prices and availability always come from the catalogue at
 * read time; nothing the client sends about price or stock is trusted.
 */
export function createCartService() {
  /**
   * Builds the cart view and reconciles stored lines with the catalogue:
   * quantities above available stock are reduced and the price the customer
   * has seen is updated. Each change is reported once as a warning.
   */
  async function getCart(userId, { extraWarnings = [] } = {}) {
    const cart = await Cart.findOne({ userId }).lean();
    if (!cart?.items.length) return { ...emptyCart(), warnings: extraWarnings };

    const { variants, products } = await loadCatalog(cart.items.map((i) => i.variantId));
    const warnings = [...extraWarnings];
    const fixes = [];
    const lines = cart.items.map((item) => {
      const key = String(item.variantId);
      const variant = variants.get(key);
      const product = variant && products.get(String(variant.productId));
      const maxQuantity = purchasable(variant, product);
      let status = 'ok';
      let quantity = item.quantity;

      if (!variant || !product || !variant.isActive || product.status !== 'active') {
        status = 'unavailable';
        warnings.push({
          code: 'UNAVAILABLE',
          variantId: key,
          message: `${product?.name ?? 'An item'} is no longer available`,
        });
      } else if (maxQuantity === 0) {
        status = 'out_of_stock';
        warnings.push({
          code: 'OUT_OF_STOCK',
          variantId: key,
          message: `${product.name} (${variant.sku}) is out of stock`,
        });
      } else {
        if (quantity > maxQuantity) {
          warnings.push({
            code: 'QUANTITY_REDUCED',
            variantId: key,
            message: `Only ${maxQuantity} of ${product.name} (${variant.sku}) available; quantity reduced`,
          });
          quantity = maxQuantity;
          fixes.push({ variantId: item.variantId, set: { 'items.$.quantity': quantity } });
        }
        if (item.seenPriceCentavos != null && item.seenPriceCentavos !== variant.priceCentavos) {
          warnings.push({
            code: 'PRICE_CHANGED',
            variantId: key,
            message: `The price of ${product.name} (${variant.sku}) changed`,
            previousPriceCentavos: item.seenPriceCentavos,
            priceCentavos: variant.priceCentavos,
          });
          fixes.push({
            variantId: item.variantId,
            set: { 'items.$.seenPriceCentavos': variant.priceCentavos },
          });
        }
      }

      const unitPriceCentavos = variant?.priceCentavos ?? null;
      const countable = status === 'ok';
      return {
        variantId: key,
        productId: String(item.productId),
        productName: product?.name ?? 'Unavailable product',
        productSlug: product?.status === 'active' ? product.slug : null,
        image: product?.images?.[0]
          ? { url: product.images[0].url, alt: product.images[0].alt ?? '' }
          : null,
        sku: variant?.sku ?? null,
        optionValues: (variant?.optionValues ?? []).map(({ name, value }) => ({ name, value })),
        unitPriceCentavos,
        compareAtPriceCentavos: variant?.compareAtPriceCentavos ?? null,
        quantity,
        maxQuantity,
        lowStock: countable && variant.stockOnHand <= variant.lowStockThreshold,
        lineTotalCentavos: countable ? multiplyCentavos(unitPriceCentavos, quantity) : 0,
        status,
      };
    });

    // Conditional per-line updates; a concurrent change to the same line wins.
    for (const fix of fixes) {
      await Cart.updateOne({ userId, 'items.variantId': fix.variantId }, { $set: fix.set });
    }

    const counted = lines.filter((line) => line.status === 'ok');
    return {
      items: lines,
      itemCount: counted.reduce((total, line) => total + line.quantity, 0),
      subtotalCentavos: sumCentavos(0, ...counted.map((line) => line.lineTotalCentavos)),
      currency: 'PHP',
      warnings,
    };
  }

  async function loadPurchasable(variantId) {
    const variant = await ProductVariant.findById(variantId).lean();
    const product =
      variant && (await Product.findById(variant.productId).select('name status').lean());
    if (!variant || !product || !variant.isActive || product.status !== 'active') {
      throw ApiError.conflict('PRODUCT_UNAVAILABLE', 'This item is not available');
    }
    const max = purchasable(variant, product);
    if (max === 0) throw ApiError.conflict('OUT_OF_STOCK', `${product.name} is out of stock`);
    return { variant, max };
  }

  /** Writes a line's quantity, adding the line if needed (≤ 50 lines). */
  async function setLine(userId, variant, quantity) {
    await Cart.updateOne({ userId }, { $setOnInsert: { items: [] } }, { upsert: true }).catch(
      (err) => {
        if (err.code !== 11000) throw err; // created by a concurrent request
      },
    );
    const updated = await Cart.updateOne(
      { userId, 'items.variantId': variant._id },
      {
        $set: { 'items.$.quantity': quantity, 'items.$.seenPriceCentavos': variant.priceCentavos },
      },
    );
    if (updated.matchedCount) return;
    const pushed = await Cart.updateOne(
      {
        userId,
        'items.variantId': { $ne: variant._id },
        [`items.${MAX_CART_LINES - 1}`]: { $exists: false },
      },
      {
        $push: {
          items: {
            variantId: variant._id,
            productId: variant.productId,
            quantity,
            seenPriceCentavos: variant.priceCentavos,
          },
        },
      },
    );
    if (pushed.matchedCount) return;
    // Either a concurrent request added this line (set it again) or the cart is full.
    const again = await Cart.updateOne(
      { userId, 'items.variantId': variant._id },
      { $set: { 'items.$.quantity': quantity } },
    );
    if (!again.matchedCount) {
      throw ApiError.conflict(
        'CART_FULL',
        `A cart can hold up to ${MAX_CART_LINES} different items`,
      );
    }
  }

  /** Adds to an existing line; the total is capped at available stock and 99. */
  async function addItem(userId, { variantId, quantity }) {
    const { variant, max } = await loadPurchasable(variantId);
    const cart = await Cart.findOne(
      { userId, 'items.variantId': variant._id },
      { 'items.$': 1 },
    ).lean();
    const wanted = (cart?.items[0]?.quantity ?? 0) + quantity;
    const finalQuantity = Math.min(wanted, max);
    await setLine(userId, variant, finalQuantity);
    const warnings =
      finalQuantity < wanted
        ? [
            {
              code: 'QUANTITY_LIMITED',
              variantId: String(variant._id),
              message: `Only ${max} can be added for this item`,
            },
          ]
        : [];
    return getCart(userId, { extraWarnings: warnings });
  }

  /** Sets a line's quantity; 0 removes it. Capped like addItem. */
  async function updateItem(userId, variantId, quantity) {
    if (quantity === 0) return removeItem(userId, variantId);
    const exists = await Cart.exists({ userId, 'items.variantId': variantId });
    if (!exists) throw ApiError.notFound('That item is not in your cart');
    const { variant, max } = await loadPurchasable(variantId);
    const finalQuantity = Math.min(quantity, max);
    await setLine(userId, variant, finalQuantity);
    const warnings =
      finalQuantity < quantity
        ? [
            {
              code: 'QUANTITY_LIMITED',
              variantId: String(variant._id),
              message: `Only ${max} available for this item`,
            },
          ]
        : [];
    return getCart(userId, { extraWarnings: warnings });
  }

  async function removeItem(userId, variantId) {
    await Cart.updateOne({ userId }, { $pull: { items: { variantId } } });
    return getCart(userId);
  }

  async function clear(userId) {
    await Cart.updateOne({ userId }, { $set: { items: [] } });
    return getCart(userId);
  }

  return { getCart, addItem, updateItem, removeItem, clear };
}
