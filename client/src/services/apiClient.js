import { mustSkipHttpCache, noteDataVersion } from './dataVersion.js';
import { untilServerAnswers } from './serverWakeUp.js';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/** Error thrown for any non-2xx API response, normalized from the API's error envelope. */
export class ApiClientError extends Error {
  constructor({ status, code, message, details, requestId, unreachable = false }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    /** The API was not reached: no network, or the hosting answered in its place. */
    this.unreachable = unreachable;
  }
}

// Sent by the hosting while the API is stopped or starting.
const GATEWAY_STATUSES = new Set([502, 503, 504]);

const unreachableError = (status = 0) =>
  new ApiClientError({
    status,
    code: 'NETWORK_ERROR',
    message: 'Could not reach the server. Check your connection and try again.',
    unreachable: true,
  });

/** `as: 'blob'` returns a successful answer as a file instead of JSON. */
async function rawRequest(path, { method = 'GET', body, signal, headers, as } = {}) {
  // FormData (file uploads) is sent as multipart; the browser sets its boundary header.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      signal,
      credentials: 'include',
      ...(mustSkipHttpCache() && { cache: 'reload' }),
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw unreachableError();
  }

  noteDataVersion(response.headers.get('X-Data-Version'));

  if (as === 'blob' && response.ok) {
    try {
      return { data: await response.blob() };
    } catch {
      throw new ApiClientError({
        status: 0,
        code: 'DOWNLOAD_INTERRUPTED',
        message: 'The download broke off and nothing was saved. Try again.',
      });
    }
  }

  let isJson = true;
  const payload =
    response.status === 204
      ? null
      : await response.json().catch((err) => {
          if (err?.name === 'AbortError') throw err;
          isJson = false;
          return null;
        });

  // The API always answers a GET with JSON, so anything else is a page from the hosting.
  if (method === 'GET' && !isJson) throw unreachableError(response.status);

  if (!response.ok) {
    const error = payload?.error ?? {};
    throw new ApiClientError({
      status: response.status,
      code: error.code ?? 'UNKNOWN_ERROR',
      message: error.message ?? 'Something went wrong. Please try again.',
      details: error.details,
      requestId: error.requestId,
      unreachable: GATEWAY_STATUSES.has(response.status),
    });
  }

  return { data: payload?.data, meta: payload?.meta };
}

/** Only reads wait for a sleeping server: a repeated change could be applied twice. */
function send(path, options) {
  if ((options.method ?? 'GET') !== 'GET') return rawRequest(path, options);
  return untilServerAnswers(() => rawRequest(path, options), { signal: options.signal });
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
      (err) => {
        // The session may still be good; it just cannot be renewed during a restore.
        if (err?.code === 'RESTORE_IN_PROGRESS') throw err;
        return err instanceof ApiClientError && err.code === 'SESSION_ROTATED';
      },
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
    return await send(path, options);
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
