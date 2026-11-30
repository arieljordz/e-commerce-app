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
import { createEmailService } from './integrations/email/index.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { originCheck } from './middleware/originCheck.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** Wires services together. Tests can pass replacements (e.g. a capturing email service). */
export function createServices({ config, logger, emailService }) {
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
  return { emailService: email, auditLogs, authService, usersService };
}

/**
 * Builds the Express app without connecting to the database or listening,
 * so tests can exercise it directly with supertest.
 */
export function createApp({ config, logger, emailService, rateLimits }) {
  const app = express();
  const services = createServices({ config, logger, emailService });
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
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
