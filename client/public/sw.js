// Service worker (ADR-021, ADR-027). Opens the store from a saved copy of the build, so the
// page appears at once even while the server that also serves it is asleep.
//
// Deliberately small:
// - API requests are never cached or intercepted: prices, stock, carts, accounts and orders
//   must be live, and nothing personal is left on the device after sign-out.
// - Only the files of one build are cached. They are the same for every visitor.
// - A new build waits until the visitor presses Reload (or closes every tab), because pages
//   already open still need the script files of their own build.
//
// The build fills in the two values below (scripts/serviceWorkerPrecache.js). VERSION is made
// from the content of the files, so it changes by itself.
const VERSION = '__VERSION__';
const PRECACHE = ['__PRECACHE__'];

const PREFIX = 'store-build-';
const CACHE = PREFIX + VERSION;
// `offline-` caches were made by the first version of this worker.
const OWN_CACHES = [PREFIX, 'offline-'];
const PAGE = '/index.html';
const OFFLINE_PAGE = '/offline.html';

self.addEventListener('install', (event) => {
  // Names under /assets contain a hash. The others must not come from the browser's own cache.
  const requests = PRECACHE.map(
    (path) => new Request(path, { cache: path.startsWith('/assets/') ? 'default' : 'reload' }),
  );
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const isOld = (key) => key !== CACHE && OWN_CACHES.some((prefix) => key.startsWith(prefix));
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter(isOld).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const fromCache = (path) => caches.match(path, { cacheName: CACHE, ignoreVary: true });

/** The same addresses the server answers with index.html (server/src/middleware/clientApp.js). */
function isPageVisit(request, { pathname }) {
  return (
    request.mode === 'navigate' &&
    !/^\/(api|uploads|assets)(\/|$)/i.test(pathname) &&
    !/\.[^/]+$/.test(pathname)
  );
}

async function openPage(request) {
  const page = await fromCache(PAGE);
  if (page) return page;
  // The browser dropped the saved copy.
  try {
    return await fetch(request);
  } catch {
    return (await fromCache(OFFLINE_PAGE)) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (isPageVisit(request, url)) {
    event.respondWith(openPage(request));
  } else if (PRECACHE.includes(url.pathname)) {
    event.respondWith(fromCache(url.pathname).then((file) => file ?? fetch(request)));
  }
});
