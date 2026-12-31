import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { serviceWorkerPrecache } from './scripts/serviceWorkerPrecache.js';

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerPrecache()],
  server: {
    port: 5173,
    // Same-origin API in development, as in production, where the API serves the store (ADR-025).
    proxy: {
      '/api': { target: 'http://localhost:5000', changeOrigin: false },
      // Images saved by the API's local storage driver (STORAGE_PROVIDER=local).
      '/uploads': { target: 'http://localhost:5000', changeOrigin: false },
    },
  },
  build: {
    // The CSP allows fonts from our own origin only, so never inline them as data: URLs.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
    // Room for more than one slow wait (asyncUtilTimeout in src/test/setup.js) per test.
    testTimeout: 30000,
    // Tests check the fallback store name, so a developer's own .env must not change it.
    env: { VITE_APP_NAME: 'My Online Store' },
  },
});
