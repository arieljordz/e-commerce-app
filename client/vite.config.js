import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Same-origin API in development, mirroring the Vercel rewrite in production.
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
  },
});
