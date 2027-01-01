import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { ApiError } from '../utils/ApiError.js';

const MINUTE = 60 * 1000;

// Limits from docs/ARCHITECTURE.md §4. In-memory store: valid while the API runs
// as a single instance; switch to a shared store before scaling out.
export const DEFAULT_RATE_LIMITS = Object.freeze({
  login: { windowMs: 15 * MINUTE, limit: 5 },
  register: { windowMs: 60 * MINUTE, limit: 5 },
  passwordReset: { windowMs: 60 * MINUTE, limit: 5 },
  passwordChange: { windowMs: 15 * MINUTE, limit: 5 },
  refresh: { windowMs: 15 * MINUTE, limit: 30 },
  // Per signed-in customer. Checkout previews are where voucher codes are tried,
  // so this also caps code guessing at a few per minute.
  checkout: { windowMs: 15 * MINUTE, limit: 60 },
  placeOrder: { windowMs: 15 * MINUTE, limit: 20 },
  review: { windowMs: 60 * MINUTE, limit: 20 },
  // Ceiling for every API request per IP (scrapers, runaway clients).
  api: { windowMs: 5 * MINUTE, limit: 1000 },
  // Gateways deliver from a few IPs and retry; this only stops floods of forged calls.
  webhook: { windowMs: MINUTE, limit: 300 },
});

const perUser = (req) => String(req.user?._id ?? ipKeyGenerator(req.ip));

function limiter({ windowMs, limit }, options = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(_req, _res, next) {
      next(new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Please try again later.'));
    },
    ...options,
  });
}

/** Creates fresh limiters (one set per app instance, so tests don't share counters). */
export function createRateLimiters(overrides = {}) {
  const limits = { ...DEFAULT_RATE_LIMITS, ...overrides };
  return {
    // Per IP + email, counting only failed attempts.
    login: limiter(limits.login, {
      skipSuccessfulRequests: true,
      keyGenerator: (req) =>
        `${ipKeyGenerator(req.ip)}|${String(req.body?.email ?? '')
          .trim()
          .toLowerCase()}`,
    }),
    register: limiter(limits.register),
    passwordReset: limiter(limits.passwordReset),
    passwordChange: limiter(limits.passwordChange, { keyGenerator: perUser }),
    // Asking for the password again (backup, restore): as many wrong tries as signing in.
    confirmPassword: limiter(limits.login, {
      keyGenerator: perUser,
      skipSuccessfulRequests: true,
      requestWasSuccessful: (_req, res) => !res.locals.wrongPassword,
    }),
    refresh: limiter(limits.refresh),
    checkout: limiter(limits.checkout, { keyGenerator: perUser }),
    placeOrder: limiter(limits.placeOrder, { keyGenerator: perUser }),
    review: limiter(limits.review, { keyGenerator: perUser }),
    // Health checks come from the platform and must never be limited.
    api: limiter(limits.api, { skip: (req) => req.path.startsWith('/health') }),
    webhook: limiter(limits.webhook),
  };
}
