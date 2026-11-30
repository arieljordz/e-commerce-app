const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/** Error thrown for any non-2xx API response, normalized from the API's error envelope. */
export class ApiClientError extends Error {
  constructor({ status, code, message, details, requestId }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

async function rawRequest(path, { method = 'GET', body, signal, headers } = {}) {
  // FormData (file uploads) is sent as multipart; the browser sets its boundary header.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      signal,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
    });
  }

  const payload = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    const error = payload?.error ?? {};
    throw new ApiClientError({
      status: response.status,
      code: error.code ?? 'UNKNOWN_ERROR',
      message: error.message ?? 'Something went wrong. Please try again.',
      details: error.details,
      requestId: error.requestId,
    });
  }

  return { data: payload?.data, meta: payload?.meta };
}

// Endpoints where a 401 means "wrong credentials / no session", never "access token expired".
const NO_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

let refreshInFlight = null;
const sessionExpiredListeners = new Set();

/** Called when the session can't be refreshed any more (signed out elsewhere, expired, revoked). */
export function onSessionExpired(listener) {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

/** One refresh at a time; concurrent 401s wait for the same attempt. */
function refreshSession() {
  refreshInFlight ??= rawRequest('/auth/refresh', { method: 'POST' })
    .then(
      () => true,
      // Another tab rotated the token a moment ago; our cookie is already the new one.
      (err) => err instanceof ApiClientError && err.code === 'SESSION_ROTATED',
    )
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/**
 * Calls the API. Cookies are always sent (auth is cookie-based, never localStorage).
 * An expired access token is refreshed once and the request retried.
 * Resolves with `{ data, meta }`; rejects with ApiClientError.
 */
export async function apiRequest(path, options = {}) {
  try {
    return await rawRequest(path, options);
  } catch (err) {
    const shouldRefresh =
      err instanceof ApiClientError &&
      err.status === 401 &&
      !options.isRetry &&
      !NO_REFRESH_PATHS.has(path);
    if (!shouldRefresh) throw err;

    if (!(await refreshSession())) {
      for (const listener of sessionExpiredListeners) listener();
      throw err;
    }
    return apiRequest(path, { ...options, isRetry: true });
  }
}
