import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { centavosSchema, paginationSchema } from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES } from './order.model.js';
import { ORDER_NUMBER_PATTERN } from './orderNumber.js';
import { ADMIN_TRANSITIONS } from './adminOrders.service.js';

const orderParams = z.object({
  orderNumber: z.string().trim().toUpperCase().regex(ORDER_NUMBER_PATTERN, 'Unknown order'),
});
const reason = (label = 'reason') => z.string().trim().min(3, `Give a short ${label}`).max(300);
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));

const listQuery = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  q: z.string().trim().max(254).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  ...paginationSchema({ defaultLimit: 20, maxLimit: 100 }),
});

export const transitionSchema = z.object({
  to: z.enum(Object.keys(ADMIN_TRANSITIONS)),
  note: z.string().trim().max(500).optional(),
  courierName: optionalText(100),
  trackingReference: optionalText(100),
  collectedAmountCentavos: centavosSchema.optional(),
});

/** Admin: /api/v1/admin/orders */
export function createAdminOrdersRouter({ adminOrdersService }) {
  const router = Router();
  const one = validate({ params: orderParams });
  const withBody = (body) => validate({ params: orderParams, body });
  const number = (req) => req.validated.params.orderNumber;

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await adminOrdersService.list(req.validated.query));
  });

  router.get('/:orderNumber', one, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await adminOrdersService.get(number(req)) });
  });

  router.post('/:orderNumber/transitions', withBody(transitionSchema), async (req, res) => {
    res.json({
      data: await adminOrdersService.transition(number(req), req.validated.body, adminContext(req)),
    });
  });

  router.post(
    '/:orderNumber/cancel',
    withBody(z.object({ reason: reason() })),
    async (req, res) => {
      res.json({
        data: await adminOrdersService.cancel(number(req), req.validated.body, adminContext(req)),
      });
    },
  );

  router.patch(
    '/:orderNumber/shipping-fee',
    withBody(z.object({ shippingFeeCentavos: centavosSchema, reason: reason() })),
    async (req, res) => {
      res.json({
        data: await adminOrdersService.changeShippingFee(
          number(req),
          req.validated.body,
          adminContext(req),
        ),
      });
    },
  );

  router.post(
    '/:orderNumber/refunds',
    withBody(
      z.object({
        amountCentavos: centavosSchema.min(1),
        providerReference: z.string().trim().min(3, 'Enter the gateway refund reference').max(100),
        reason: reason(),
      }),
    ),
    async (req, res) => {
      res.json({
        data: await adminOrdersService.recordRefund(
          number(req),
          req.validated.body,
          adminContext(req),
        ),
      });
    },
  );

  router.patch(
    '/:orderNumber/note',
    withBody(
      z.object({
        adminNote: z
          .string()
          .trim()
          .max(2000)
          .nullable()
          .transform((value) => value || null),
      }),
    ),
    async (req, res) => {
      res.json({
        data: await adminOrdersService.setNote(number(req), req.validated.body, adminContext(req)),
      });
    },
  );

  return router;
}
