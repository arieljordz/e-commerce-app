import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/authenticate.js';

const pass = (_req, _res, next) => next();
import { centavosSchema, objectIdSchema, paginationSchema } from '../../utils/schemas.js';
import { ApiError } from '../../utils/ApiError.js';
import { PAYMENT_METHODS } from './order.model.js';
import { ORDER_NUMBER_PATTERN } from './orderNumber.js';
import { PAYMENT_CHANNELS } from '../payments/payment.model.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const paymentChannel = z.enum(PAYMENT_CHANNELS);

// Unknown codes are reported as a checkout problem, so only the shape is checked here.
const voucherCode = z
  .string()
  .trim()
  .toUpperCase()
  .max(20)
  .regex(/^[A-Z0-9]*$/, 'Voucher codes use letters and numbers only')
  .optional()
  .transform((value) => value || undefined);

export const previewSchema = z.object({
  addressId: objectIdSchema.optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  paymentChannel: paymentChannel.optional(),
  voucherCode,
});

export const placeOrderSchema = z.object({
  addressId: objectIdSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  // Required for online payment: which wallet the gateway checkout opens with.
  paymentChannel: paymentChannel.optional(),
  voucherCode,
  customerNote: z
    .string()
    .trim()
    .max(500, 'Keep the note under 500 characters')
    .nullable()
    .optional()
    .transform((value) => value || null),
  // The total the customer saw and confirmed; a different server total is refused.
  expectedTotalCentavos: centavosSchema,
});

const orderParams = z.object({
  orderNumber: z.string().trim().toUpperCase().regex(ORDER_NUMBER_PATTERN, 'Unknown order'),
});
const cancelSchema = z.object({ reason: z.string().trim().max(500).optional() });
const listQuery = z.object(paginationSchema({ defaultLimit: 10, maxLimit: 50 }));

function idempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (!key || !UUID_PATTERN.test(key)) {
    throw ApiError.validation([
      { path: 'Idempotency-Key', message: 'An Idempotency-Key header (UUID) is required' },
    ]);
  }
  return key.toLowerCase();
}

/** /api/v1/checkout */
export function createCheckoutRouter({ authenticate, checkoutService, rateLimits }) {
  const router = Router();
  router.use(authenticate, requireRole('customer'), rateLimits?.checkout ?? pass);

  router.post('/preview', validate({ body: previewSchema }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await checkoutService.preview(req.user._id, req.validated.body) });
  });

  return router;
}

/** /api/v1/orders — the signed-in customer's own orders. */
export function createOrdersRouter({
  authenticate,
  checkoutService,
  ordersService,
  paymentsService,
  rateLimits,
}) {
  const router = Router();
  router.use(authenticate, requireRole('customer'));

  router.post(
    '/',
    rateLimits?.placeOrder ?? pass,
    validate({ body: placeOrderSchema }),
    async (req, res) => {
      const key = idempotencyKey(req);
      const { order, payment, replayed } = await checkoutService.placeOrder(
        req.user,
        req.validated.body,
        key,
      );
      res.status(replayed ? 200 : 201).json({ data: { order, payment } });
    },
  );

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await ordersService.list(req.user._id, req.validated.query));
  });

  router.get('/:orderNumber', validate({ params: orderParams }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await ordersService.get(req.user._id, req.validated.params.orderNumber) });
  });

  // Pay now / try again for an online order still inside its payment hold.
  router.post(
    '/:orderNumber/payment-attempts',
    validate({ params: orderParams }),
    async (req, res) => {
      const payment = await paymentsService.retryAttempt(
        req.user._id,
        req.validated.params.orderNumber,
      );
      res.status(201).json({ data: { payment } });
    },
  );

  router.post(
    '/:orderNumber/cancel',
    validate({ params: orderParams, body: cancelSchema }),
    async (req, res) => {
      const { params, body } = req.validated;
      res.json({
        data: await ordersService.cancelByCustomer(req.user._id, params.orderNumber, body),
      });
    },
  );

  return router;
}
