import { ApiError } from './ApiError.js';

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Reads the required `Idempotency-Key` header (a UUID the client generates once
 * per user intent and reuses for retries). Returns it lower-cased.
 */
export function requireIdempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (!key || !UUID_PATTERN.test(key)) {
    throw ApiError.validation([
      { path: 'Idempotency-Key', message: 'An Idempotency-Key header (UUID) is required' },
    ]);
  }
  return key.toLowerCase();
}
