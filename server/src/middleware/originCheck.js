import { ApiError } from '../utils/ApiError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (ADR-012), on top of SameSite=Lax cookies:
 * state-changing requests from a browser must come from an allowed origin.
 * Requests without an Origin header (curl, server-to-server) carry no browser
 * cookies by accident, so they are allowed through.
 */
export function originCheck(allowedOrigins) {
  return function checkOrigin(req, _res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    if (req.get('sec-fetch-site') === 'cross-site') {
      throw ApiError.forbidden('Cross-site requests are not allowed');
    }
    const origin = req.get('origin');
    if (origin && !allowedOrigins.includes(origin)) {
      throw ApiError.forbidden('Request origin is not allowed');
    }
    next();
  };
}
