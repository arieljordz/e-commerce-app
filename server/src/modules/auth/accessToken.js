import { SignJWT, jwtVerify } from 'jose';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const ISSUER = 'store-api';
const AUDIENCE = 'store-web';

/**
 * Short-lived HS256 JWT carried in an HttpOnly cookie. `iatMs` is the issue
 * time in milliseconds so tokens issued before a password change can be
 * rejected precisely (JWT `iat` only has one-second resolution).
 */
export function createAccessTokens(secret) {
  const key = new TextEncoder().encode(secret);

  async function sign(user) {
    return new SignJWT({ role: user.role, iatMs: Date.now() })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(user._id))
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(key);
  }

  /** Returns the payload, or null for any invalid/expired token. */
  async function verify(token) {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      return payload;
    } catch {
      return null;
    }
  }

  return { sign, verify };
}
