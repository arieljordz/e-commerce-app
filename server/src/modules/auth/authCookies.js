import { ACCESS_TOKEN_TTL_SECONDS } from './accessToken.js';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
// The refresh token is only ever sent to the auth endpoints.
const REFRESH_PATH = '/api/v1/auth';

function baseOptions(secure) {
  return { httpOnly: true, secure, sameSite: 'lax' };
}

export function setAuthCookies(res, { accessToken, refreshToken, refreshExpiresAt }, { secure }) {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...baseOptions(secure),
    path: '/',
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...baseOptions(secure),
    path: REFRESH_PATH,
    expires: refreshExpiresAt,
  });
}

export function clearAuthCookies(res, { secure }) {
  res.clearCookie(ACCESS_COOKIE, { ...baseOptions(secure), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseOptions(secure), path: REFRESH_PATH });
}
