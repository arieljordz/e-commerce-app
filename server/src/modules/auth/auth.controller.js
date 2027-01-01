import { toPublicUser } from '../users/user.model.js';
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from './authCookies.js';

export function requestContext(req) {
  return { ip: req.ip, userAgent: req.get('user-agent'), requestId: req.id };
}

export function createAuthController({ authService, config }) {
  const cookieOptions = { secure: config.cookieSecure };

  return {
    async register(req, res) {
      const { user, tokens } = await authService.register(req.validated.body, requestContext(req));
      setAuthCookies(res, tokens, cookieOptions);
      res.status(201).json({ data: { user: toPublicUser(user) } });
    },

    async login(req, res) {
      const { user, tokens } = await authService.login(req.validated.body, requestContext(req));
      setAuthCookies(res, tokens, cookieOptions);
      res.json({ data: { user: toPublicUser(user) } });
    },

    async refresh(req, res) {
      try {
        const { tokens } = await authService.refresh(
          req.cookies?.[REFRESH_COOKIE],
          requestContext(req),
        );
        setAuthCookies(res, tokens, cookieOptions);
        res.status(204).end();
      } catch (err) {
        // A dead session's cookies are useless; clear them so the client starts clean.
        // SESSION_ROTATED keeps them: the cookie jar already holds the newer token. During a
        // restore the session may still be good.
        if (!['SESSION_ROTATED', 'RESTORE_IN_PROGRESS'].includes(err.code))
          clearAuthCookies(res, cookieOptions);
        throw err;
      }
    },

    async logout(req, res) {
      await authService.logout(req.cookies?.[REFRESH_COOKIE]);
      clearAuthCookies(res, cookieOptions);
      res.status(204).end();
    },

    async forgotPassword(req, res) {
      await authService.forgotPassword(req.validated.body);
      res.status(202).json({
        data: { message: 'If an account exists for that email, a reset link has been sent.' },
      });
    },

    async resetPassword(req, res) {
      await authService.resetPassword(req.validated.body);
      clearAuthCookies(res, cookieOptions);
      res.status(204).end();
    },

    me(req, res) {
      res.json({ data: { user: toPublicUser(req.user) } });
    },
  };
}
