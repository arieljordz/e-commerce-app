import { randomInt } from 'node:crypto';

// Crockford base-32: no I, L, O or U, so numbers are easy to read out over the phone.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** ORD-YYMMDD-XXXXXX, dated in Philippine time. Uniqueness is enforced by an index. */
export function generateOrderNumber(now = new Date()) {
  const date = new Date(now.getTime() + MANILA_OFFSET_MS).toISOString().slice(2, 10);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) suffix += ALPHABET[randomInt(ALPHABET.length)];
  return `ORD-${date.replace(/-/g, '')}-${suffix}`;
}

export const ORDER_NUMBER_PATTERN = /^ORD-\d{6}-[0-9A-HJKMNP-TV-Z]{6}$/;
