import { createHash, createHmac, randomBytes } from 'node:crypto';

/** URL-safe random token with 256 bits of entropy. */
export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

/** SHA-256 hex digest. Used to store tokens so a database leak doesn't expose usable tokens. */
export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

/** Keyed hash of an IP address: lets us correlate requests without storing raw IPs. */
export function hashIp(secret, ip) {
  if (!ip) return undefined;
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32);
}
