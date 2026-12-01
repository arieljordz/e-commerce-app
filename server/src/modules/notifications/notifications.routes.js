import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { idParamsSchema, paginationSchema } from '../../utils/schemas.js';

const listQuery = z.object({
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  ...paginationSchema({ defaultLimit: 20, maxLimit: 50 }),
});

/** /api/v1/me/notifications — any signed-in user (customers and admins) sees their own. */
export function createNotificationsRouter({ authenticate, notificationsService }) {
  const router = Router();
  router.use(authenticate);

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await notificationsService.list(req.user._id, req.validated.query));
  });

  router.get('/unread-count', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: { unreadCount: await notificationsService.unreadCount(req.user._id) } });
  });

  router.post('/read-all', async (req, res) => {
    res.json({ data: await notificationsService.markAllRead(req.user._id) });
  });

  router.post('/:id/read', validate({ params: idParamsSchema }), async (req, res) => {
    res.json({ data: await notificationsService.markRead(req.user._id, req.validated.params.id) });
  });

  return router;
}
