import mongoose from 'mongoose';
import { Product } from './product.model.js';
import { ProductVariant, toOptionKey } from './productVariant.model.js';
import { toAdminVariant } from './products.dto.js';
import { ApiError } from '../../utils/ApiError.js';

const AUDITED_FIELDS = [
  'sku',
  'priceCentavos',
  'compareAtPriceCentavos',
  'lowStockThreshold',
  'isActive',
];

/** Keeps the product's denormalized price range in sync with its active variants. */
export async function recomputePriceRange(productId, { session } = {}) {
  const [range] = await ProductVariant.aggregate([
    { $match: { productId: new mongoose.Types.ObjectId(String(productId)), isActive: true } },
    { $group: { _id: null, min: { $min: '$priceCentavos' }, max: { $max: '$priceCentavos' } } },
  ]).session(session ?? null);
  await Product.updateOne(
    { _id: productId },
    { $set: { priceMinCentavos: range?.min ?? null, priceMaxCentavos: range?.max ?? null } },
    { session },
  );
}

/**
 * Matches submitted option values to the product's options (case-insensitive)
 * and returns them in the product's own spelling and order. A simple product
 * (no options) takes no option values.
 */
export function normalizeOptionValues(productOptions, submitted) {
  if (submitted.length !== productOptions.length) {
    throw ApiError.badRequest(
      productOptions.length
        ? `Choose one value for each option: ${productOptions.map((o) => o.name).join(', ')}`
        : 'This product has no options, so its variant takes no option values',
    );
  }
  return productOptions.map((option) => {
    const match = submitted.find((s) => s.name.toLowerCase() === option.name.toLowerCase());
    const value = match && option.values.find((v) => v.toLowerCase() === match.value.toLowerCase());
    if (!value) {
      throw ApiError.badRequest(`"${match?.value ?? ''}" is not a value of option ${option.name}`);
    }
    return { name: option.name, value };
  });
}

// insertMany reports duplicates as a bulk write error without keyPattern,
// so the index name in the message is checked too.
function duplicateKeyError(err) {
  if (err?.code !== 11000) return null;
  const message = String(err.message);
  if (err.keyPattern?.sku || message.includes('sku_1')) {
    return ApiError.conflict('SKU_TAKEN', 'That SKU is already in use');
  }
  if (err.keyPattern?.optionKey || message.includes('optionKey_1')) {
    return ApiError.conflict('VARIANT_EXISTS', 'A variant with those options already exists');
  }
  return null;
}

export function createVariantsService({ auditLogs, inventoryService }) {
  /**
   * Creates one or more variants with their opening stock. Variants, inventory
   * movements, the price range and the audit entry commit together or not at all.
   */
  async function createVariants(productId, inputs, { actor, context }) {
    const product = await Product.findById(productId).lean();
    if (!product) throw ApiError.notFound('Product not found');

    const docs = inputs.map((input) => {
      const optionValues = normalizeOptionValues(product.options, input.optionValues);
      return {
        productId: product._id,
        sku: input.sku,
        optionValues,
        optionKey: toOptionKey(optionValues),
        priceCentavos: input.priceCentavos,
        compareAtPriceCentavos: input.compareAtPriceCentavos ?? null,
        stockOnHand: input.initialStock,
        lowStockThreshold: input.lowStockThreshold,
        isActive: input.isActive,
      };
    });
    if (new Set(docs.map((d) => d.optionKey)).size !== docs.length) {
      throw ApiError.badRequest('Each variant needs a different combination of options');
    }

    // Friendly errors first; the unique indexes still guard against races.
    const taken = await ProductVariant.findOne({ sku: { $in: docs.map((d) => d.sku) } }).lean();
    if (taken) throw ApiError.conflict('SKU_TAKEN', `SKU ${taken.sku} is already in use`);
    const existing = await ProductVariant.findOne({
      productId: product._id,
      optionKey: { $in: docs.map((d) => d.optionKey) },
    }).lean();
    if (existing) {
      throw ApiError.conflict(
        'VARIANT_EXISTS',
        `A variant for ${existing.optionKey} already exists`,
      );
    }

    try {
      const created = await mongoose.connection.transaction(async (session) => {
        const variants = await ProductVariant.insertMany(docs, { session });
        await inventoryService.recordInitialStock(
          variants.map((variant) => ({ variant })),
          { actorId: actor.id, session },
        );
        await recomputePriceRange(product._id, { session });
        await auditLogs.record(
          {
            actor,
            action: 'variant.created',
            entityType: 'product',
            entityId: product._id,
            summary: `Added ${variants.length} variant(s) to ${product.name}`,
            changes: {
              after: variants.map((v) => ({
                sku: v.sku,
                optionKey: v.optionKey,
                priceCentavos: v.priceCentavos,
                stockOnHand: v.stockOnHand,
              })),
            },
          },
          context,
          { session },
        );
        return variants;
      });
      return created.map(toAdminVariant);
    } catch (err) {
      throw duplicateKeyError(err) ?? err;
    }
  }

  /** Price, compare-at, threshold, active flag and (until first ordered) SKU. Stock is not edited here. */
  async function updateVariant(variantId, input, { actor, context }) {
    const variant = await ProductVariant.findById(variantId);
    if (!variant) throw ApiError.notFound('Variant not found');

    if (input.sku !== undefined && input.sku !== variant.sku) {
      if (variant.hasBeenOrdered) {
        throw ApiError.conflict(
          'SKU_LOCKED',
          'The SKU of a variant that has been ordered cannot change',
        );
      }
      if (await ProductVariant.exists({ sku: input.sku, _id: { $ne: variant._id } })) {
        throw ApiError.conflict('SKU_TAKEN', 'That SKU is already in use');
      }
    }

    const price = input.priceCentavos ?? variant.priceCentavos;
    const compareAt =
      input.compareAtPriceCentavos !== undefined
        ? input.compareAtPriceCentavos
        : variant.compareAtPriceCentavos;
    if (compareAt != null && compareAt <= price) {
      throw ApiError.validation([
        {
          path: 'compareAtPriceCentavos',
          message: 'Compare-at price must be higher than the price',
        },
      ]);
    }

    if (input.isActive === false && variant.isActive) {
      const product = await Product.findById(variant.productId).select('status').lean();
      const othersActive = await ProductVariant.exists({
        productId: variant.productId,
        isActive: true,
        _id: { $ne: variant._id },
      });
      if (product?.status === 'active' && !othersActive) {
        throw ApiError.conflict(
          'LAST_ACTIVE_VARIANT',
          'An active product needs at least one active variant. Archive the product instead.',
        );
      }
    }

    const keys = Object.keys(input);
    const before = Object.fromEntries(keys.map((key) => [key, variant[key] ?? null]));
    variant.set(input);

    try {
      await mongoose.connection.transaction(async (session) => {
        await variant.save({ session });
        await recomputePriceRange(variant.productId, { session });
        await auditLogs.record(
          {
            actor,
            action: 'variant.updated',
            entityType: 'productVariant',
            entityId: variant._id,
            summary: `Updated variant ${variant.sku}`,
            changes: {
              before,
              after: Object.fromEntries(
                keys.filter((k) => AUDITED_FIELDS.includes(k)).map((k) => [k, variant[k] ?? null]),
              ),
            },
          },
          context,
          { session },
        );
      });
    } catch (err) {
      throw duplicateKeyError(err) ?? err;
    }
    return toAdminVariant(variant);
  }

  return { createVariants, updateVariant };
}
