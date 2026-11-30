import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/authenticate.js';
import { objectIdSchema } from '../../utils/schemas.js';

const productParams = z.object({ productId: objectIdSchema });

/** /api/v1/wishlist — the signed-in customer's own wishlist. */
export function createWishlistRouter({ authenticate, wishlistService }) {
  const router = Router();
  router.use(authenticate, requireRole('customer'));

  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await wishlistService.get(req.user._id) });
  });

  router.put('/:productId', validate({ params: productParams }), async (req, res) => {
    await wishlistService.add(req.user._id, req.validated.params.productId);
    res.status(204).end();
  });

  router.delete('/:productId', validate({ params: productParams }), async (req, res) => {
    await wishlistService.remove(req.user._id, req.validated.params.productId);
    res.status(204).end();
  });

  return router;
}
