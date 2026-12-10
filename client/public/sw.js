// Service worker (ADR-021). Makes the store installable and shows a clear offline page.
//
// Deliberately small:
// - API responses are never cached: prices, stock, carts, accounts and orders must be live,
//   and nothing personal is left on the device after sign-out.
// - Pages are always fetched from the network; only when that fails is the offline page shown.
// - Hashed /assets are already cached for a year by the browser (client/vercel.json).
// Bump VERSION when the precached files change, so old caches are removed.
const VERSION = 'v3'; // v3: offline page shows the bag mark
const CACHE = `offline-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/offline.css', '/theme-init.js', '/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Only same-origin page loads are handled; everything else goes to the network untouched. */
function isPageLoad(request) {
  if (request.method !== 'GET' || request.mode !== 'navigate') return false;
  const url = new URL(request.url);
  return url.origin === self.location.origin && !url.pathname.startsWith('/api/');
}

async function pageOrOffline(request) {
  try {
    return await fetch(request);
  } catch {
    const offline = await caches.match(OFFLINE_URL, { cacheName: CACHE });
    return offline ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  if (isPageLoad(event.request)) {
    event.respondWith(pageOrOffline(event.request));
    return;
  }
  // Offline-page assets, so the offline page renders without a connection.
  const url = new URL(event.request.url);
  if (
    event.request.method === 'GET' &&
    url.origin === self.location.origin &&
    PRECACHE.includes(url.pathname) &&
    url.pathname !== OFFLINE_URL
  ) {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match(url.pathname, { cacheName: CACHE });
        return cached ?? Response.error();
      }),
    );
  }
});
