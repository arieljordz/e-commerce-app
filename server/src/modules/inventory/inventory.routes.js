import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { objectIdSchema, paginationSchema } from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { MOVEMENT_TYPES } from './inventoryMovement.model.js';

export const adjustmentSchema = z.object({
  variantId: objectIdSchema,
  type: z.enum(['restock', 'adjustment']),
  quantityDelta: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((value) => value !== 0, 'Quantity change cannot be zero'),
  reason: z.string().trim().min(3, 'Give a short reason').max(300),
});

const movementsQuerySchema = z.object({
  variantId: objectIdSchema.optional(),
  type: z.enum(MOVEMENT_TYPES).optional(),
  ...paginationSchema({ defaultLimit: 50, maxLimit: 100 }),
});

const lowStockQuerySchema = z.object(paginationSchema({ defaultLimit: 50, maxLimit: 100 }));

/** Admin: /api/v1/admin/inventory (role checked by the admin router). */
export function createAdminInventoryRouter({ inventoryService }) {
  const router = Router();

  router.post('/adjustments', validate({ body: adjustmentSchema }), async (req, res) => {
    res
      .status(201)
      .json({ data: await inventoryService.adjust(req.validated.body, adminContext(req)) });
  });

  router.get('/movements', validate({ query: movementsQuerySchema }), async (req, res) => {
    res.json(await inventoryService.listMovements(req.validated.query));
  });

  router.get('/low-stock', validate({ query: lowStockQuerySchema }), async (req, res) => {
    res.json(await inventoryService.lowStock(req.validated.query));
  });

  return router;
}
