import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, ApiClientError, onSessionExpired } from './apiClient.js';

function mockFetch(impl) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

const unauthorized = () =>
  Response.json(
    { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
    { status: 401 },
  );

afterEach(() => vi.unstubAllGlobals());

describe('apiRequest', () => {
  it('sends credentials and JSON, and unwraps the data envelope', async () => {
    const fetchMock = mockFetch(async () =>
      Response.json({ data: { ok: true }, meta: { page: 1 } }),
    );

    const result = await apiRequest('/things', { method: 'POST', body: { a: 1 } });

    expect(result).toEqual({ data: { ok: true }, meta: { page: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/things');
    expect(init.credentials).toBe('include');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"a":1}');
  });

  it('handles 204 No Content', async () => {
    mockFetch(async () => new Response(null, { status: 204 }));
    await expect(apiRequest('/x', { method: 'POST' })).resolves.toEqual({
      data: undefined,
      meta: undefined,
    });
  });

  it('throws ApiClientError from the error envelope', async () => {
    mockFetch(async () =>
      Response.json(
        { error: { code: 'OUT_OF_STOCK', message: 'Not enough stock', requestId: 'r-1' } },
        { status: 409 },
      ),
    );

    await expect(apiRequest('/orders')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 409,
      code: 'OUT_OF_STOCK',
      requestId: 'r-1',
    });
  });

  it('maps network failures to NETWORK_ERROR once the server has answered before', async () => {
    mockFetch(async () => Response.json({ data: 'ok' }));
    await apiRequest('/x');
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });

    const error = await apiRequest('/x').catch((e) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.code).toBe('NETWORK_ERROR');
  });
});

describe('session refresh', () => {
  it('refreshes once on 401 and retries the request', async () => {
    let refreshed = false;
    const fetchMock = mockFetch(async (url) => {
      if (url === '/api/v1/auth/refresh') {
        refreshed = true;
        return new Response(null, { status: 204 });
      }
      return refreshed ? Response.json({ data: 'ok' }) : unauthorized();
    });

    await expect(apiRequest('/me')).resolves.toEqual({ data: 'ok', meta: undefined });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/me',
      '/api/v1/auth/refresh',
      '/api/v1/me',
    ]);
  });

  it('shares one refresh between concurrent requests', async () => {
    let refreshCalls = 0;
    let refreshed = false;
    mockFetch(async (url) => {
      if (url === '/api/v1/auth/refresh') {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        refreshed = true;
        return new Response(null, { status: 204 });
      }
      return refreshed ? Response.json({ data: url }) : unauthorized();
    });

    await Promise.all([apiRequest('/a'), apiRequest('/b'), apiRequest('/c')]);
    expect(refreshCalls).toBe(1);
  });

  it('retries after SESSION_ROTATED (another tab refreshed first)', async () => {
    let calls = 0;
    mockFetch(async (url) => {
      if (url === '/api/v1/auth/refresh') {
        return Response.json(
          { error: { code: 'SESSION_ROTATED', message: 'retry' } },
          { status: 401 },
        );
      }
      calls += 1;
      return calls === 1 ? unauthorized() : Response.json({ data: 'ok' });
    });

    await expect(apiRequest('/me')).resolves.toMatchObject({ data: 'ok' });
  });

  it('gives up and reports an expired session when refresh fails', async () => {
    mockFetch(async () => unauthorized());
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    await expect(apiRequest('/me')).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it('never refreshes for login failures', async () => {
    const fetchMock = mockFetch(async () =>
      Response.json({ error: { code: 'INVALID_CREDENTIALS', message: 'x' } }, { status: 401 }),
    );

    await expect(apiRequest('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
