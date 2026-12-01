import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/authenticate.js';

const pass = (_req, _res, next) => next();
import {
  idParamsSchema,
  objectIdSchema,
  paginationSchema,
  slugSchema,
} from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { ORDER_NUMBER_PATTERN } from '../orders/orderNumber.js';
import { REVIEW_STATUSES } from './review.model.js';

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => value || null);

export const createReviewSchema = z.object({
  orderNumber: z.string().trim().toUpperCase().regex(ORDER_NUMBER_PATTERN, 'Unknown order'),
  rating: z.number().int().min(1).max(5),
  title: optionalText(100),
  body: optionalText(2000),
});

const pageQuery = z.object(paginationSchema({ defaultLimit: 10, maxLimit: 50 }));

/**
 * Mounted at /api/v1/products before the catalogue router:
 *   GET  /:slug/reviews       public, published only
 *   POST /:productId/reviews  customers with a delivered order containing the product
 */
export function createProductReviewsRouter({ authenticate, reviewsService, rateLimits }) {
  const router = Router();

  router.get(
    '/:slug/reviews',
    validate({ params: z.object({ slug: slugSchema }), query: pageQuery }),
    async (req, res) => {
      res.json(await reviewsService.listPublished(req.validated.params.slug, req.validated.query));
    },
  );

  router.post(
    '/:productId/reviews',
    authenticate,
    requireRole('customer'),
    rateLimits?.review ?? pass,
    validate({ params: z.object({ productId: objectIdSchema }), body: createReviewSchema }),
    async (req, res) => {
      const review = await reviewsService.create(
        req.user,
        req.validated.params.productId,
        req.validated.body,
      );
      res.status(201).json({ data: review });
    },
  );

  return router;
}

const adminListQuery = z.object({
  status: z.enum(REVIEW_STATUSES).optional(),
  ...paginationSchema({ defaultLimit: 20, maxLimit: 100 }),
});
const moderateSchema = z.object({
  status: z.enum(['published', 'rejected']),
  reason: z.string().trim().max(300).optional(),
});

/** Admin: /api/v1/admin/reviews */
export function createAdminReviewsRouter({ reviewsService }) {
  const router = Router();

  router.get('/', validate({ query: adminListQuery }), async (req, res) => {
    res.json(await reviewsService.list(req.validated.query));
  });

  router.post(
    '/:id/moderate',
    validate({ params: idParamsSchema, body: moderateSchema }),
    async (req, res) => {
      const { params, body } = req.validated;
      res.json({ data: await reviewsService.moderate(params.id, body, adminContext(req)) });
    },
  );

  return router;
}
