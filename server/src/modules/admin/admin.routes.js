import { Router } from 'express';
import { requireRole } from '../../middleware/authenticate.js';
import { createAdminCategoriesRouter } from '../categories/categories.routes.js';
import { createAdminInventoryRouter } from '../inventory/inventory.routes.js';
import { createAdminSettingsRouter } from '../settings/storeSettings.routes.js';
import {
  createAdminProductsRouter,
  createAdminVariantsRouter,
} from '../products/products.routes.js';

/**
 * /api/v1/admin — every route below requires a signed-in admin. The role is
 * read from the database on each request (see authenticate).
 */
export function createAdminRouter({ authenticate, services }) {
  const router = Router();
  router.use(authenticate, requireRole('admin'));
  router.use('/categories', createAdminCategoriesRouter(services));
  router.use('/products', createAdminProductsRouter(services));
  router.use('/variants', createAdminVariantsRouter(services));
  router.use('/inventory', createAdminInventoryRouter(services));
  router.use('/store-settings', createAdminSettingsRouter(services));
  return router;
}
