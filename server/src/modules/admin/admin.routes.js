import { Router } from 'express';
import { requireRole } from '../../middleware/authenticate.js';
import { createAdminCategoriesRouter } from '../categories/categories.routes.js';
import { createAdminInventoryRouter } from '../inventory/inventory.routes.js';
import { createAdminSettingsRouter } from '../settings/storeSettings.routes.js';
import { createAdminOrdersRouter } from '../orders/adminOrders.routes.js';
import { createAdminVouchersRouter } from '../vouchers/vouchers.routes.js';
import { createAdminBackupRouter } from '../backup/backup.routes.js';
import { createAdminReviewsRouter } from '../reviews/reviews.routes.js';
import {
  createAdminAdminsRouter,
  createAdminCustomersRouter,
  createAuditLogsRouter,
  createDashboardRouter,
} from './adminOps.routes.js';
import {
  createAdminProductsRouter,
  createAdminVariantsRouter,
} from '../products/products.routes.js';

/**
 * /api/v1/admin — every route below requires a signed-in admin. The role is
 * read from the database on each request (see authenticate).
 */
export function createAdminRouter({ authenticate, services, rateLimits }) {
  const router = Router();
  router.use(authenticate, requireRole('admin'));
  router.use('/categories', createAdminCategoriesRouter(services));
  router.use('/products', createAdminProductsRouter(services));
  router.use('/variants', createAdminVariantsRouter(services));
  router.use('/inventory', createAdminInventoryRouter(services));
  router.use('/store-settings', createAdminSettingsRouter(services));
  router.use('/dashboard', createDashboardRouter(services));
  router.use('/orders', createAdminOrdersRouter(services));
  router.use('/vouchers', createAdminVouchersRouter(services));
  router.use('/reviews', createAdminReviewsRouter(services));
  router.use('/customers', createAdminCustomersRouter(services));
  router.use('/admins', createAdminAdminsRouter(services));
  router.use('/audit-logs', createAuditLogsRouter(services));
  router.use('/backup', createAdminBackupRouter({ ...services, rateLimits }));
  return router;
}
