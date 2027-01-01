import { RouterProvider } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../features/auth/AuthProvider.jsx';
import { ConnectionNotice } from '../features/pwa/ConnectionNotice.jsx';
import { useDataVersionCheck } from '../features/pwa/useDataVersionCheck.js';
import { UpdateNotice } from '../features/pwa/UpdateNotice.jsx';

/** Notices sit outside the routes, so they also show while a guard is checking the session. */
export function App({ router, queryClient }) {
  useDataVersionCheck();
  return (
    <QueryClientProvider client={queryClient}>
      <ConnectionNotice />
      <UpdateNotice />
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  );
}
