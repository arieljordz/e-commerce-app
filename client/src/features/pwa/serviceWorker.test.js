// @vitest-environment node
// Fills in public/sw.js as the build does, runs it in a sandbox with fake caches and network,
// and checks what it intercepts. The important guarantee: API calls are never cached.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fillServiceWorker } from '../../../scripts/serviceWorkerPrecache.js';

const WORKER = fileURLToPath(new URL('../../../public/sw.js', import.meta.url));
const ORIGIN = 'https://shop.example';
const FILES = ['/assets/index-abc.js', '/favicon.svg', '/index.html', '/offline.html'];

let dir;
let source;

/** The worker of a build whose index.html has this content. */
function buildWorker(page) {
  copyFileSync(WORKER, path.join(dir, 'sw.js'));
  writeFileSync(path.join(dir, 'index.html'), page);
  fillServiceWorker(dir);
  return readFileSync(path.join(dir, 'sw.js'), 'utf8');
}

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'store-worker-'));
  mkdirSync(path.join(dir, 'assets'));
  for (const file of FILES) writeFileSync(path.join(dir, file), file);
  source = buildWorker('one');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function loadWorker(code = source) {
  const handlers = {};
  const stores = new Map(); // cacheName -> Map(path -> response)
  const network = vi.fn(async (request) => ({ from: 'network', url: request.url }));
  const caches = {
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        addAll: async (requests) =>
          requests.forEach((r) => store.set(r.path, { from: 'cache', url: r.path, mode: r.cache })),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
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
  class Request {
    constructor(url, { cache }) {
      Object.assign(this, { path: url, cache });
    }
  }
  const Response = { error: () => ({ type: 'error' }) };
  vm.runInNewContext(code, { self, caches, fetch: network, URL, Request, Response });

  async function lifecycle(type) {
    let pending;
    handlers[type]({ waitUntil: (p) => (pending = p) });
    await pending;
  }

  /** Dispatches a fetch; resolves to the response, or null if the worker let it through. */
  async function request(url, { method = 'GET', mode = 'cors' } = {}) {
    let responded = null;
    handlers.fetch({
      request: { url: new URL(url, ORIGIN).href, method, mode },
      respondWith: (p) => (responded = p),
    });
    return responded ? await responded : null;
  }

  return {
    lifecycle,
    request,
    network,
    stores,
    self,
    message: (data) => handlers.message({ data }),
  };
}

const cacheNames = (worker) => [...worker.stores.keys()];

describe('service worker', () => {
  let worker;
  beforeEach(async () => {
    worker = loadWorker();
    await worker.lifecycle('install');
  });

  it('saves every file of the build except itself', () => {
    const [store] = worker.stores.values();
    expect([...store.keys()]).toEqual(FILES);
    // Only names with a hash may come from the browser's own cache.
    expect(store.get('/assets/index-abc.js').mode).toBe('default');
    expect(store.get('/index.html').mode).toBe('reload');
  });

  it('uses a new cache name when the build changes, and the same one when it does not', async () => {
    const nameOf = async (page) => {
      const built = loadWorker(buildWorker(page));
      await built.lifecycle('install');
      return cacheNames(built)[0];
    };
    expect(cacheNames(worker)).toEqual([expect.stringMatching(/^store-build-[0-9a-f]{12}$/)]);
    expect(await nameOf('one')).toBe(cacheNames(worker)[0]);
    expect(await nameOf('two')).not.toBe(cacheNames(worker)[0]);
  });

  it('waits for the visitor before replacing the running version', () => {
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
    worker.message({ type: 'SOMETHING_ELSE' });
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
    worker.message({ type: 'SKIP_WAITING' });
    expect(worker.self.skipWaiting).toHaveBeenCalledOnce();
  });

  it('removes only its own old caches on activate', async () => {
    const [current] = cacheNames(worker);
    for (const name of ['store-build-old', 'offline-v3', 'another-app']) {
      worker.stores.set(name, new Map());
    }
    await worker.lifecycle('activate');
    expect(cacheNames(worker)).toEqual([current, 'another-app']);
    expect(worker.self.clients.claim).toHaveBeenCalled();
  });

  it('never touches API calls, other methods, unknown files or other sites', async () => {
    const page = { mode: 'navigate' };
    expect(await worker.request('/api/v1/products')).toBeNull();
    expect(await worker.request('/api/v1/cart', page)).toBeNull();
    expect(await worker.request('/api/v1/orders', { method: 'POST' })).toBeNull();
    expect(await worker.request('/products', { ...page, method: 'POST' })).toBeNull();
    expect(await worker.request('/uploads/photo', page)).toBeNull();
    expect(await worker.request('/sw.js')).toBeNull();
    expect(await worker.request('/assets/index-other.js')).toBeNull();
    expect(await worker.request('https://res.cloudinary.com/x/image.png')).toBeNull();
    expect(await worker.request('https://other.example/', page)).toBeNull();
    expect(worker.network).not.toHaveBeenCalled();
  });

  it('opens every page and its files from the saved copy, without the network', async () => {
    for (const url of ['/', '/products/blue-mug', '/admin/orders/ORD-1?tab=items']) {
      expect(await worker.request(url, { mode: 'navigate' })).toMatchObject({
        from: 'cache',
        url: '/index.html',
      });
    }
    expect(await worker.request('/assets/index-abc.js')).toMatchObject({ from: 'cache' });
    expect(worker.network).not.toHaveBeenCalled();
  });

  it('uses the network when the saved page is gone, then the offline page', async () => {
    const [store] = worker.stores.values();
    store.delete('/index.html');
    expect(await worker.request('/products', { mode: 'navigate' })).toMatchObject({
      from: 'network',
      url: `${ORIGIN}/products`,
    });
    worker.network.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await worker.request('/products', { mode: 'navigate' })).toMatchObject({
      from: 'cache',
      url: '/offline.html',
    });
  });
});
