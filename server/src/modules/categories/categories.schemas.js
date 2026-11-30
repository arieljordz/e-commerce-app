import { z } from 'zod';
import { objectIdSchema, slugSchema } from '../../utils/schemas.js';

const fields = {
  name: z.string().trim().min(1).max(60),
  slug: slugSchema.max(80),
  description: z.string().trim().max(500),
  parentId: objectIdSchema.nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(-1000).max(1000),
};

export const createCategorySchema = z.object({
  name: fields.name,
  slug: fields.slug.optional(),
  description: fields.description.optional(),
  parentId: fields.parentId.optional(),
  isActive: fields.isActive.optional(),
  sortOrder: fields.sortOrder.optional(),
});

export const updateCategorySchema = z
  .object({
    name: fields.name,
    slug: fields.slug,
    description: fields.description,
    parentId: fields.parentId,
    isActive: fields.isActive,
    sortOrder: fields.sortOrder,
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field to change');
