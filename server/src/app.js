import { randomUUID } from 'node:crypto';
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
import { createCheckoutService } from './modules/orders/checkout.service.js';
import { createOrdersService } from './modules/orders/orders.service.js';
import { createCheckoutRouter, createOrdersRouter } from './modules/orders/orders.routes.js';
import { createEmailService } from './integrations/email/index.js';
import { createStorage, LOCAL_UPLOAD_DIR } from './integrations/storage/index.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { originCheck } from './middleware/originCheck.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** Wires services together. Tests can pass replacements (e.g. a capturing email service). */
export function createServices({ config, logger, emailService, storage }) {
  const email =
    emailService ??
    createEmailService({
      provider: config.emailProvider,
      isProduction: config.isProduction,
      logger,
    });
  const auditLogs = createAuditLogService({ ipHashSecret: config.ipHashSecret });
  const authService = createAuthService({ config, emailService: email, logger });
  const usersService = createUsersService({ auditLogs });
  const imageStorage = storage ?? createStorage({ config });
  const inventoryService = createInventoryService({ auditLogs });
  const categoriesService = createCategoriesService({ auditLogs });
  const productsService = createProductsService({ auditLogs, storage: imageStorage, logger });
  const variantsService = createVariantsService({ auditLogs, inventoryService });
  const catalogService = createCatalogService({ categoriesService });
  const cartService = createCartService();
  const wishlistService = createWishlistService();
  const addressesService = createAddressesService();
  const storeSettingsService = createStoreSettingsService({ auditLogs });
  const checkoutService = createCheckoutService({
    storeSettingsService,
    inventoryService,
    emailService: email,
    logger,
    appUrl: config.appUrl,
  });
  const ordersService = createOrdersService({ inventoryService });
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
  };
}

/**
 * Builds the Express app without connecting to the database or listening,
 * so tests can exercise it directly with supertest.
 */
export function createApp({ config, logger, emailService, storage, rateLimits }) {
  const app = express();
  const services = createServices({ config, logger, emailService, storage });
  const limiters = createRateLimiters(rateLimits);
  const authenticate = createAuthenticate(services.authService.accessTokens);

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
    }),
  );
  // Payment webhooks (Phase 5) need the raw body and are mounted before this parser.
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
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
    '/me',
    createMeRouter({
      authenticate,
      usersService: services.usersService,
      authService: services.authService,
      config,
      rateLimits: limiters,
    }),
  );
  api.use('/categories', createCategoriesRouter(services));
  api.use('/products', createProductsRouter(services));
  api.use('/cart', createCartRouter({ authenticate, cartService: services.cartService }));
  api.use(
    '/wishlist',
    createWishlistRouter({ authenticate, wishlistService: services.wishlistService }),
  );
  api.use('/checkout', createCheckoutRouter({ authenticate, ...services }));
  api.use('/orders', createOrdersRouter({ authenticate, ...services }));
  api.use('/admin', createAdminRouter({ authenticate, services }));
  app.use('/api/v1', api);

  // Development image storage (production uses Cloudinary URLs directly).
  if (services.storage.provider === 'local') {
    app.use(
      '/uploads',
      express.static(LOCAL_UPLOAD_DIR, { index: false, dotfiles: 'deny', maxAge: '1h' }),
    );
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
