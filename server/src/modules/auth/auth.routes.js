import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from './auth.schemas.js';

export function createAuthRouter({ controller, authenticate, rateLimits }) {
  const router = Router();

  router.post(
    '/register',
    rateLimits.register,
    validate({ body: registerSchema }),
    controller.register,
  );
  router.post('/login', rateLimits.login, validate({ body: loginSchema }), controller.login);
  router.post('/refresh', rateLimits.refresh, controller.refresh);
  // No access token needed: logout works from the refresh cookie, even after the access token expired.
  router.post('/logout', controller.logout);
  router.post(
    '/forgot-password',
    rateLimits.passwordReset,
    validate({ body: forgotPasswordSchema }),
    controller.forgotPassword,
  );
  router.post(
    '/reset-password',
    rateLimits.passwordReset,
    validate({ body: resetPasswordSchema }),
    controller.resetPassword,
  );
  router.get('/me', authenticate, controller.me);

  return router;
}
