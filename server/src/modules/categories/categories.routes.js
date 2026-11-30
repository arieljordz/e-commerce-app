import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { idParamsSchema } from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { createCategorySchema, updateCategorySchema } from './categories.schemas.js';

/** Public: /api/v1/categories */
export function createCategoriesRouter({ categoriesService }) {
  const router = Router();
  router.get('/', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ data: await categoriesService.getPublicTree() });
  });
  return router;
}

/** Admin: /api/v1/admin/categories (role checked by the admin router). */
export function createAdminCategoriesRouter({ categoriesService }) {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json({ data: await categoriesService.listAll() });
  });

  router.post('/', validate({ body: createCategorySchema }), async (req, res) => {
    const category = await categoriesService.create(req.validated.body, adminContext(req));
    res.status(201).json({ data: category });
  });

  router.patch(
    '/:id',
    validate({ params: idParamsSchema, body: updateCategorySchema }),
    async (req, res) => {
      const category = await categoriesService.update(
        req.validated.params.id,
        req.validated.body,
        adminContext(req),
      );
      res.json({ data: category });
    },
  );

  router.delete('/:id', validate({ params: idParamsSchema }), async (req, res) => {
    await categoriesService.remove(req.validated.params.id, adminContext(req));
    res.status(204).end();
  });

  return router;
}
