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

/**
 * Calls the API. Cookies are always sent (auth is cookie-based, never localStorage).
 * Resolves with `{ data, meta }`; rejects with ApiClientError.
 */
export async function apiRequest(path, { method = 'GET', body, signal, headers } = {}) {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      signal,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
    });
  }

  const payload = await response.json().catch(() => null);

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
