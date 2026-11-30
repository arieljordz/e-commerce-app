import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '../services/apiClient.js';

/**
 * Server-state cache. Client errors (4xx) are not retried: they will not fix
 * themselves. Network and 5xx errors are retried once.
 */
export function createQueryClient({ retry } = {}) {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry:
          retry ??
          ((failureCount, error) =>
            failureCount < 1 &&
            !(error instanceof ApiClientError && error.status >= 400 && error.status < 500)),
      },
      mutations: { retry: false },
    },
  });
}
