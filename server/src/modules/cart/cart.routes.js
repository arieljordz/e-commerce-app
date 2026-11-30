import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/authenticate.js';
import { objectIdSchema } from '../../utils/schemas.js';
import { MAX_LINE_QUANTITY } from './cart.model.js';

const variantParams = z.object({ variantId: objectIdSchema });
const addSchema = z.object({
  variantId: objectIdSchema,
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY).default(1),
});
const updateSchema = z.object({ quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY) });

/** /api/v1/cart — the signed-in customer's own cart (scoped by req.user, never by a URL id). */
export function createCartRouter({ authenticate, cartService }) {
  const router = Router();
  router.use(authenticate, requireRole('customer'));

  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await cartService.getCart(req.user._id) });
  });

  router.post('/items', validate({ body: addSchema }), async (req, res) => {
    res.json({ data: await cartService.addItem(req.user._id, req.validated.body) });
  });

  router.patch(
    '/items/:variantId',
    validate({ params: variantParams, body: updateSchema }),
    async (req, res) => {
      const { variantId } = req.validated.params;
      const { quantity } = req.validated.body;
      res.json({ data: await cartService.updateItem(req.user._id, variantId, quantity) });
    },
  );

  router.delete('/items/:variantId', validate({ params: variantParams }), async (req, res) => {
    res.json({ data: await cartService.removeItem(req.user._id, req.validated.params.variantId) });
  });

  router.delete('/', async (req, res) => {
    res.json({ data: await cartService.clear(req.user._id) });
  });

  return router;
}
