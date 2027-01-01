import { User } from '../modules/users/user.model.js';
import { ACCESS_COOKIE } from '../modules/auth/authCookies.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Verifies the access-token cookie and loads the user on every request, so a
 * deactivated account or a password change takes effect immediately.
 * Sets req.user (lean document without passwordHash).
 *
 * With `restoreLock`, customers' tokens from before the last restore are no longer valid.
 */
export function createAuthenticate(accessTokens, restoreLock) {
  return async function authenticate(req, _res, next) {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw ApiError.unauthorized();

    const payload = await accessTokens.verify(token);
    if (!payload?.sub) throw ApiError.unauthorized();

    const user = await User.findById(payload.sub).lean();
    if (!user || !user.isActive) throw ApiError.unauthorized();

    // Tokens issued before the latest password change are no longer valid.
    if (user.passwordChangedAt && Number(payload.iatMs) < user.passwordChangedAt.getTime()) {
      throw ApiError.unauthorized();
    }

    if (restoreLock && user.role !== 'admin') {
      const { dataVersion } = await restoreLock.read();
      if (Number(payload.iatMs) < dataVersion) throw ApiError.unauthorized();
    }

    req.user = user;
    next();
  };
}

/** Use after authenticate. Role comes from the database, not the token. */
export function requireRole(...roles) {
  return function checkRole(req, _res, next) {
    if (!req.user) throw ApiError.unauthorized();
    if (!roles.includes(req.user.role)) throw ApiError.forbidden();
    next();
  };
}
