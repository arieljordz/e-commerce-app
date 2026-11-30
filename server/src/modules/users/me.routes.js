import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { toPublicUser } from './user.model.js';
import { changePasswordSchema, updateProfileSchema } from './users.schemas.js';
import { setAuthCookies } from '../auth/authCookies.js';
import { requestContext } from '../auth/auth.controller.js';

/** Routes for the signed-in user's own account: /api/v1/me */
export function createMeRouter({ authenticate, usersService, authService, config, rateLimits }) {
  const router = Router();
  router.use(authenticate);

  router.patch('/', validate({ body: updateProfileSchema }), async (req, res) => {
    const user = await usersService.updateProfile(req.user._id, req.validated.body);
    res.json({ data: { user: toPublicUser(user) } });
  });

  router.post(
    '/password',
    rateLimits.passwordChange,
    validate({ body: changePasswordSchema }),
    async (req, res) => {
      const { tokens } = await authService.changePassword(
        req.user._id,
        req.validated.body,
        requestContext(req),
      );
      setAuthCookies(res, tokens, { secure: config.cookieSecure });
      res.status(204).end();
    },
  );

  return router;
}
