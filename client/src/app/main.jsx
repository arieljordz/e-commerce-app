import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from './queryClient.js';
import { routes } from './routes.jsx';
import { AuthProvider } from '../features/auth/AuthProvider.jsx';
import { initTheme } from '../features/theme/theme.js';
import { registerServiceWorker } from '../features/pwa/registerServiceWorker.js';
import '@fontsource-variable/plus-jakarta-sans';
import '../styles/index.css';

initTheme();
registerServiceWorker();

const router = createBrowserRouter(routes);
const queryClient = createQueryClient();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
