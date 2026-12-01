import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../app/queryClient.js';
import { routes } from '../app/routes.jsx';
import { AuthProvider } from '../features/auth/AuthProvider.jsx';

export const customerUser = {
  id: 'u1',
  name: 'Juan Dela Cruz',
  email: 'juan@example.com',
  phone: null,
  role: 'customer',
};
export const adminUser = { ...customerUser, id: 'a1', email: 'owner@example.com', role: 'admin' };

const unauthorized = [401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }];

/**
 * Replaces fetch with a table of "METHOD /path" → [status, body] or (requestBody) => [status, body].
 * Returns the list of calls made. Unlisted routes answer 404.
 */
export function mockApi(table) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const key = `${init.method ?? 'GET'} ${String(url).replace('/api/v1', '')}`;
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : (init.body ?? undefined);
      calls.push({ key, body, headers: init.headers ?? {} });
      // An exact entry ("GET /products?page=2") wins over one without the query string.
      const entry = table[key] ?? table[key.split('?')[0]];
      const [status, payload] =
        typeof entry === 'function'
          ? entry(body)
          : (entry ?? [404, { error: { code: 'NOT_FOUND', message: `No mock for ${key}` } }]);
      return status === 204 ? new Response(null, { status }) : Response.json(payload, { status });
    }),
  );
  return calls;
}

/** Signed-in as `user` (or anonymous when null), plus any extra API routes. */
export function mockSession(user, extra = {}) {
  return mockApi({
    'GET /auth/me': user ? [200, { data: { user } }] : unauthorized,
    'POST /auth/refresh': unauthorized,
    ...extra,
  });
}

export function renderApp(path) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  // A fresh cache per test, without retries, so failures show immediately.
  const queryClient = createQueryClient({ retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}
