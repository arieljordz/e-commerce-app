// @vitest-environment node
// Runs public/sw.js in a sandbox with fake caches and network, and checks what it
// intercepts. The important guarantee: API calls and other requests are never cached.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync(
  fileURLToPath(new URL('../../../public/sw.js', import.meta.url)),
  'utf8',
);
const ORIGIN = 'https://shop.example';

function loadWorker({ online = true } = {}) {
  const handlers = {};
  const stores = new Map(); // cacheName -> Map(url -> body)
  const network = vi.fn(async (request) => {
    if (!online) throw new TypeError('Failed to fetch');
    return { ok: true, from: 'network', url: typeof request === 'string' ? request : request.url };
  });
  const caches = {
    open: vi.fn(async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        addAll: async (urls) => urls.forEach((u) => store.set(u, { from: 'cache', url: u })),
      };
    }),
    keys: async () => [...stores.keys()],
    delete: vi.fn(async (name) => stores.delete(name)),
    match: async (url, { cacheName } = {}) => stores.get(cacheName)?.get(url),
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  vm.runInNewContext(source, {
    self,
    caches,
    fetch: network,
    URL,
    Response: { error: () => ({ type: 'error' }) },
    Promise,
  });

  async function lifecycle(type) {
    let pending;
    handlers[type]({ waitUntil: (p) => (pending = p) });
    await pending;
  }

  /** Dispatches a fetch; resolves to the response, or null if the worker let it through. */
  async function request(path, { method = 'GET', mode = 'cors' } = {}) {
    let responded = null;
    handlers.fetch({
      request: { url: new URL(path, ORIGIN).href, method, mode },
      respondWith: (p) => (responded = p),
    });
    return responded ? await responded : null;
  }

  return { lifecycle, request, network, caches, stores, self };
}

describe('service worker', () => {
  let worker;
  beforeEach(async () => {
    worker = loadWorker();
    await worker.lifecycle('install');
  });

  it('precaches only the offline page and its assets, then activates at once', () => {
    const [[name, store]] = [...worker.stores];
    expect(name).toMatch(/^offline-/);
    expect([...store.keys()].sort()).toEqual(
      ['/favicon.svg', '/offline.css', '/offline.html', '/theme-init.js'].sort(),
    );
    expect(worker.self.skipWaiting).toHaveBeenCalled();
  });

  it('removes caches from older versions on activate', async () => {
    worker.stores.set('offline-v0', new Map());
    await worker.lifecycle('activate');
    expect(worker.caches.delete).toHaveBeenCalledWith('offline-v0');
    expect(worker.stores.has('offline-v0')).toBe(false);
    expect(worker.self.clients.claim).toHaveBeenCalled();
  });

  it('never touches API calls, other methods, assets or other sites', async () => {
    expect(await worker.request('/api/v1/products')).toBeNull();
    expect(await worker.request('/api/v1/cart', { mode: 'navigate' })).toBeNull();
    expect(await worker.request('/api/v1/orders', { method: 'POST' })).toBeNull();
    expect(await worker.request('/assets/index-abc.js')).toBeNull();
    expect(await worker.request('https://res.cloudinary.com/x/image.png')).toBeNull();
    expect(await worker.request('https://other.example/', { mode: 'navigate' })).toBeNull();
    expect(worker.network).not.toHaveBeenCalled();
  });

  it('loads pages from the network when online', async () => {
    const res = await worker.request('/products', { mode: 'navigate' });
    expect(res).toMatchObject({ from: 'network', url: `${ORIGIN}/products` });
  });

  it('shows the offline page when a page cannot be loaded', async () => {
    const offline = loadWorker({ online: false });
    // Install needs no network here: the fake cache fills itself.
    await offline.lifecycle('install');
    const res = await offline.request('/account/orders', { mode: 'navigate' });
    expect(res).toMatchObject({ from: 'cache', url: '/offline.html' });
    const css = await offline.request('/offline.css');
    expect(css).toMatchObject({ from: 'cache', url: '/offline.css' });
  });
});
