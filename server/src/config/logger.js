import pino from 'pino';

// Paths removed from every log line. Covers request/response headers that carry
// credentials and common secret-bearing fields if they are ever logged as objects.
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
];

export function createLogger({ level = 'info' } = {}) {
  return pino({
    level,
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  });
}
