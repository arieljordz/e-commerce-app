import { z } from 'zod';
import {
  centavosSchema,
  objectIdSchema,
  paginationSchema,
  slugSchema,
} from '../../utils/schemas.js';
import { MAX_OPTION_VALUES, MAX_OPTIONS, PRODUCT_STATUSES } from './product.model.js';
import { SKU_PATTERN } from './productVariant.model.js';

const versionSchema = z.number().int().min(0);

const productFields = {
  name: z.string().trim().min(1).max(150),
  slug: slugSchema.max(160),
  description: z.string().trim().max(5000),
  categoryIds: z
    .array(objectIdSchema)
    .min(1, 'Choose at least one category')
    .max(5)
    .refine((ids) => new Set(ids).size === ids.length, 'Categories must be unique'),
  brand: z.string().trim().max(60).nullable(),
  tags: z
    .array(z.string().trim().toLowerCase().min(1).max(30))
    .max(20)
    .transform((tags) => [...new Set(tags)]),
};

export const createProductSchema = z.object({
  name: productFields.name,
  description: productFields.description.optional(),
  categoryIds: productFields.categoryIds,
  brand: productFields.brand.optional(),
  tags: productFields.tags.optional(),
});

export const updateProductSchema = z
  .object({
    version: versionSchema,
    name: productFields.name.optional(),
    slug: productFields.slug.optional(),
    description: productFields.description.optional(),
    categoryIds: productFields.categoryIds.optional(),
    brand: productFields.brand.optional(),
    tags: productFields.tags.optional(),
  })
  .refine((body) => Object.keys(body).length > 1, 'Send at least one field to change');

export const productStatusSchema = z.object({ status: z.enum(PRODUCT_STATUSES) });

function uniqueCaseInsensitive(values) {
  return new Set(values.map((value) => value.toLowerCase())).size === values.length;
}

// "|" and "=" are separators in a variant's optionKey.
const optionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[^|=]+$/, 'cannot contain | or ='),
  values: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(40)
        .regex(/^[^|=]+$/, 'cannot contain | or ='),
    )
    .min(1)
    .max(MAX_OPTION_VALUES)
    .refine(uniqueCaseInsensitive, 'Option values must be unique'),
});

export const setOptionsSchema = z.object({
  version: versionSchema,
  options: z
    .array(optionSchema)
    .max(MAX_OPTIONS)
    .refine(
      (options) => uniqueCaseInsensitive(options.map((option) => option.name)),
      'Option names must be unique',
    ),
});

const skuSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(SKU_PATTERN, 'SKU must be 3–40 characters: letters, numbers and hyphens');

const compareAtSchema = centavosSchema.min(1).nullable();

function compareAtAbovePrice(variant) {
  return (
    variant.compareAtPriceCentavos == null ||
    variant.priceCentavos == null ||
    variant.compareAtPriceCentavos > variant.priceCentavos
  );
}
const compareAtMessage = {
  message: 'Compare-at price must be higher than the price',
  path: ['compareAtPriceCentavos'],
};

export const createVariantsSchema = z.object({
  variants: z
    .array(
      z
        .object({
          optionValues: z
            .array(z.object({ name: z.string().trim().min(1), value: z.string().trim().min(1) }))
            .max(MAX_OPTIONS)
            .default([]),
          sku: skuSchema,
          priceCentavos: centavosSchema.min(1, 'Price must be greater than zero'),
          compareAtPriceCentavos: compareAtSchema.optional(),
          initialStock: z.number().int().min(0).max(1_000_000).default(0),
          lowStockThreshold: z.number().int().min(0).max(100_000).optional(),
          isActive: z.boolean().optional(),
        })
        .refine(compareAtAbovePrice, compareAtMessage),
    )
    .min(1)
    .max(200)
    .refine(
      (variants) => new Set(variants.map((v) => v.sku)).size === variants.length,
      'SKUs must be unique',
    ),
});

export const updateVariantSchema = z
  .object({
    sku: skuSchema,
    priceCentavos: centavosSchema.min(1, 'Price must be greater than zero'),
    compareAtPriceCentavos: compareAtSchema,
    lowStockThreshold: z.number().int().min(0).max(100_000),
    isActive: z.boolean(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field to change')
  .refine(compareAtAbovePrice, compareAtMessage);

export const imageParamsSchema = z.object({ id: objectIdSchema, imageId: objectIdSchema });

export const uploadImageBodySchema = z.object({ alt: z.string().trim().max(150).default('') });

export const updateImageSchema = z.object({ alt: z.string().trim().max(150) });

export const reorderImagesSchema = z.object({
  imageIds: z
    .array(objectIdSchema)
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, 'Image ids must be unique'),
});

export const adminListProductsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  category: objectIdSchema.optional(),
  ...paginationSchema({ defaultLimit: 20, maxLimit: 100 }),
});

const pesoFilter = z.coerce.number().int().min(0).max(10_000_000);

export const publicListProductsSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    category: slugSchema.max(80).optional(),
    // Whole pesos in the URL (e.g. ?minPrice=500), compared in centavos.
    minPrice: pesoFilter.optional(),
    maxPrice: pesoFilter.optional(),
    sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc', 'name']).optional(),
    ...paginationSchema({ defaultLimit: 24, maxLimit: 60 }),
  })
  .refine(
    (query) => query.minPrice == null || query.maxPrice == null || query.minPrice <= query.maxPrice,
    { message: 'Minimum price must not exceed maximum price', path: ['minPrice'] },
  );

export const slugParamsSchema = z.object({ slug: slugSchema.max(160) });
