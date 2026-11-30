import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, ApiClientError } from './apiClient.js';

function mockFetch(impl) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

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

  it('maps network failures to NETWORK_ERROR', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });

    const error = await apiRequest('/x').catch((e) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.code).toBe('NETWORK_ERROR');
  });
});
