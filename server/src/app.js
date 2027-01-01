import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { healthRouter } from './modules/health/health.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createAuthController } from './modules/auth/auth.controller.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createUsersService } from './modules/users/users.service.js';
import { createMeRouter } from './modules/users/me.routes.js';
import { createAuditLogService } from './modules/audit-logs/auditLogs.service.js';
import { createCategoriesService } from './modules/categories/categories.service.js';
import { createCategoriesRouter } from './modules/categories/categories.routes.js';
import { createProductsService } from './modules/products/products.service.js';
import { createVariantsService } from './modules/products/variants.service.js';
import { createCatalogService } from './modules/products/catalog.service.js';
import { createProductsRouter } from './modules/products/products.routes.js';
import { createInventoryService } from './modules/inventory/inventory.service.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createCartService } from './modules/cart/cart.service.js';
import { createCartRouter } from './modules/cart/cart.routes.js';
import { createWishlistService } from './modules/wishlist/wishlist.service.js';
import { createWishlistRouter } from './modules/wishlist/wishlist.routes.js';
import { createAddressesService } from './modules/addresses/addresses.service.js';
import { createAddressesRouter } from './modules/addresses/addresses.routes.js';
import { createStoreSettingsService } from './modules/settings/storeSettings.service.js';
import { createPublicStoreRouter } from './modules/settings/storeSettings.routes.js';
import { createCheckoutService } from './modules/orders/checkout.service.js';
import { createOrdersService } from './modules/orders/orders.service.js';
import { createCheckoutRouter, createOrdersRouter } from './modules/orders/orders.routes.js';
import { createPaymentsService } from './modules/payments/payments.service.js';
import { createSandboxRouter, createWebhookRouter } from './modules/payments/payments.routes.js';
import { createPaymentProvider } from './integrations/payments/index.js';
import { createVouchersService } from './modules/vouchers/vouchers.service.js';
import { createNotificationsService } from './modules/notifications/notifications.service.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createReviewsService } from './modules/reviews/reviews.service.js';
import { createProductReviewsRouter } from './modules/reviews/reviews.routes.js';
import { createAdminOrdersService } from './modules/orders/adminOrders.service.js';
import { createAdminCustomersService } from './modules/admin/adminCustomers.service.js';
import { createDashboardService } from './modules/admin/dashboard.service.js';
import { createBackupService } from './modules/backup/backup.service.js';
import { createRestoreGate, createRestoreLock } from './modules/backup/restoreLock.js';
import { createEmailService } from './integrations/email/index.js';
import { createStorage, LOCAL_UPLOAD_DIR } from './integrations/storage/index.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { originCheck } from './middleware/originCheck.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { createClientApp } from './middleware/clientApp.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** Wires services together. Tests can pass replacements (e.g. a capturing email service). */
export function createServices({ config, logger, emailService, storage, paymentProvider, backup }) {
  const email =
    emailService ??
    createEmailService({
      provider: config.emailProvider,
      isProduction: config.isProduction,
      logger,
      smtp: config.email.smtp,
    });
  const auditLogs = createAuditLogService({ ipHashSecret: config.ipHashSecret });
  const restoreLock = createRestoreLock({
    getDb: () => (mongoose.connection.readyState === 1 ? mongoose.connection.db : undefined),
  });
  const authService = createAuthService({ config, emailService: email, logger, restoreLock });
  const usersService = createUsersService({ auditLogs });
  const imageStorage = storage ?? createStorage({ config });
  const inventoryService = createInventoryService({ auditLogs });
  const categoriesService = createCategoriesService({ auditLogs });
  restoreLock.onDataReplaced(categoriesService.invalidate);
  const productsService = createProductsService({ auditLogs, storage: imageStorage, logger });
  const variantsService = createVariantsService({ auditLogs, inventoryService });
  const catalogService = createCatalogService({ categoriesService });
  const cartService = createCartService();
  const wishlistService = createWishlistService();
  const addressesService = createAddressesService();
  const notificationsService = createNotificationsService({
    logger,
    emailService: email,
    emailOrderUpdates: config.email.orderUpdates && email.delivers !== false,
    appUrl: config.appUrl,
  });
  const vouchersService = createVouchersService({ auditLogs });
  const reviewsService = createReviewsService({ auditLogs, notificationsService });
  const provider =
    paymentProvider === undefined ? createPaymentProvider({ config }) : paymentProvider;
  const storeSettingsService = createStoreSettingsService({
    auditLogs,
    onlinePaymentConfigured: Boolean(provider),
  });
  const paymentsService = createPaymentsService({
    provider,
    inventoryService,
    vouchersService,
    notificationsService,
    emailService: email,
    logger,
    appUrl: config.appUrl,
  });
  const checkoutService = createCheckoutService({
    storeSettingsService,
    inventoryService,
    vouchersService,
    paymentsService,
    emailService: email,
    logger,
    appUrl: config.appUrl,
  });
  const ordersService = createOrdersService({
    inventoryService,
    paymentsService,
    vouchersService,
    reviewsService,
  });
  const adminOrdersService = createAdminOrdersService({
    inventoryService,
    vouchersService,
    paymentsService,
    notificationsService,
    auditLogs,
  });
  const adminCustomersService = createAdminCustomersService({ auditLogs, authService });
  const dashboardService = createDashboardService({ inventoryService });
  const backupService = createBackupService({
    auditLogs,
    ipHashSecret: config.ipHashSecret,
    restoreLock,
    storage: imageStorage,
    logger,
    ...backup,
  });
  return {
    emailService: email,
    storage: imageStorage,
    auditLogs,
    authService,
    usersService,
    inventoryService,
    categoriesService,
    productsService,
    variantsService,
    catalogService,
    cartService,
    wishlistService,
    addressesService,
    storeSettingsService,
    checkoutService,
    ordersService,
    paymentsService,
    paymentProvider: provider,
    vouchersService,
    notificationsService,
    reviewsService,
    adminOrdersService,
    adminCustomersService,
    dashboardService,
    backupService,
    restoreLock,
  };
}

/**
 * Builds the Express app without connecting to the database or listening,
 * so tests can exercise it directly with supertest. With `clientDir` it also serves
 * the built store from that directory.
 */
export function createApp({
  config,
  logger,
  emailService,
  storage,
  rateLimits,
  paymentProvider,
  clientDir,
  backup,
}) {
  const app = express();
  const services = createServices({
    config,
    logger,
    emailService,
    storage,
    paymentProvider,
    backup,
  });
  // The server process runs the payment expiry job with these services.
  app.locals.services = services;
  const limiters = createRateLimiters(rateLimits);
  const authenticate = createAuthenticate(services.authService.accessTokens, services.restoreLock);

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(
    pinoHttp({
      logger,
      genReqId(req, res) {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
            ? incoming
            : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      // One page view loads several of the store's files; they would drown the API's lines.
      autoLogging: { ignore: (req) => req.url.startsWith('/assets/') },
      // Keep logs small and free of query strings, which may carry tokens.
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, path: req.url?.split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      customLogLevel(_req, res, err) {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
    }),
  );

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin and server-to-server requests have no Origin header.
        callback(null, !origin || config.clientOrigins.includes(origin));
      },
      credentials: true,
      exposedHeaders: ['X-Data-Version'],
    }),
  );
  // Before everything that can change data, webhooks included.
  app.use('/api/v1', createRestoreGate(services.restoreLock));
  // Payment webhooks need the raw body (signature over the exact bytes), so they are
  // mounted before the JSON parser. No Origin check: the gateway calls them server-to-server.
  app.use(
    '/api/v1/payments/webhooks',
    limiters.webhook,
    createWebhookRouter({ paymentsService: services.paymentsService, logger }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(limiters.api);
  api.use(originCheck(config.clientOrigins));
  api.use('/health', healthRouter);
  api.use(
    '/auth',
    createAuthRouter({
      controller: createAuthController({ authService: services.authService, config }),
      authenticate,
      rateLimits: limiters,
    }),
  );
  // Before /me, whose router authenticates every request it sees.
  api.use(
    '/me/addresses',
    createAddressesRouter({ authenticate, addressesService: services.addressesService }),
  );
  api.use(
    '/me/notifications',
    createNotificationsRouter({
      authenticate,
      notificationsService: services.notificationsService,
    }),
  );
  api.use(
    '/me',
    createMeRouter({
      authenticate,
      usersService: services.usersService,
      authService: services.authService,
      config,
      rateLimits: limiters,
    }),
  );
  api.use('/store', createPublicStoreRouter(services));
  api.use('/categories', createCategoriesRouter(services));
  // Reviews first: /products/:slug/reviews and /products/:productId/reviews.
  api.use(
    '/products',
    createProductReviewsRouter({
      authenticate,
      reviewsService: services.reviewsService,
      rateLimits: limiters,
    }),
  );
  api.use('/products', createProductsRouter(services));
  api.use('/cart', createCartRouter({ authenticate, cartService: services.cartService }));
  api.use(
    '/wishlist',
    createWishlistRouter({ authenticate, wishlistService: services.wishlistService }),
  );
  api.use('/checkout', createCheckoutRouter({ authenticate, ...services, rateLimits: limiters }));
  api.use('/orders', createOrdersRouter({ authenticate, ...services, rateLimits: limiters }));
  if (services.paymentProvider?.key === 'sandbox') {
    api.use(
      '/payments/sandbox',
      createSandboxRouter({
        authenticate,
        paymentsService: services.paymentsService,
        provider: services.paymentProvider,
      }),
    );
  }
  api.use('/admin', createAdminRouter({ authenticate, services, rateLimits: limiters }));
  app.use('/api/v1', api);

  // Development image storage (production uses Cloudinary URLs directly).
  if (services.storage.provider === 'local') {
    app.use(
      '/uploads',
      express.static(LOCAL_UPLOAD_DIR, { index: false, dotfiles: 'deny', maxAge: '1h' }),
    );
  }

  if (clientDir) app.use(createClientApp(clientDir));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
