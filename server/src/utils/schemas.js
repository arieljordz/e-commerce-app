import { z } from 'zod';

// Shared request-schema building blocks.

export const objectIdSchema = z.string().regex(/^[0-9a-f]{24}$/i, 'must be a valid id');

export const idParamsSchema = z.object({ id: objectIdSchema });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lower-case letters, numbers and single hyphens');

/** ?page&limit with a per-surface maximum (60 storefront, 100 admin). */
export function paginationSchema({ defaultLimit = 24, maxLimit = 60 } = {}) {
  return {
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
  };
}

export function pageMeta({ page, limit }, total) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export const centavosSchema = z.number().int().min(0).max(1_000_000_000);

/** Escapes user text for use inside a RegExp. */
export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
