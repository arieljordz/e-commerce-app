import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { App } from './App.jsx';
import { createQueryClient } from './queryClient.js';
import { routes } from './routes.jsx';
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
    <App router={router} queryClient={queryClient} />
  </StrictMode>,
);
