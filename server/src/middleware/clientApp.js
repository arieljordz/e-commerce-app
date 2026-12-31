import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

/** Where `npm run build -w client` puts the built store. */
export const CLIENT_BUILD_DIR = fileURLToPath(new URL('../../../client/dist', import.meta.url));

/**
 * Security headers of the store's pages. They replace helmet's defaults, which would block
 * Cloudinary images. Keep in step with client/vercel.json (clientApp.test.js compares them).
 */
export const PAGE_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://res.cloudinary.com; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
});

// Never answered with the store's page: a wrong API address must stay a JSON 404, and a
// missing script or image must not come back as HTML.
const NOT_A_PAGE = /^\/(api|uploads|assets)(\/|$)/i;

/** The build directory when it holds a built store, otherwise undefined (API-only service). */
export function findClientBuild(dir = CLIENT_BUILD_DIR) {
  return existsSync(path.join(dir, 'index.html')) ? dir : undefined;
}

/**
 * Serves the built store from the API's own address (ADR-025): files as they are, and
 * index.html for every page address, so links such as /products/<slug> survive a refresh.
 */
export function createClientApp(dir) {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!/^\/(api|uploads)(\/|$)/i.test(req.path)) res.set(PAGE_HEADERS);
    next();
  });

  // Vite puts a hash in these names, so a changed file always has a new address.
  router.use(
    '/assets',
    express.static(path.join(dir, 'assets'), { index: false, immutable: true, maxAge: '1y' }),
  );
  // Everything else (icons, manifest) keeps its name, so browsers must ask again. The service
  // worker decides which build visitors get, so nothing may answer with an old copy of it.
  router.use(
    express.static(dir, {
      index: false,
      setHeaders: (res, file) => {
        if (path.basename(file) === 'sw.js') res.set('Cache-Control', 'no-cache');
      },
    }),
  );

  router.use((req, res, next) => {
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    if (!isRead || NOT_A_PAGE.test(req.path) || path.extname(req.path)) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: dir, cacheControl: false });
  });

  return router;
}
