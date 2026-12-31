import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { findClientBuild, PAGE_HEADERS } from '../src/middleware/clientApp.js';
import { buildTestApp } from './helpers.js';

const PAGE = '<!doctype html><title>Store page</title>';

let dir;
let app;

beforeAll(() => {
  // A tiny stand-in for client/dist, so these tests do not need a client build.
  dir = mkdtempSync(path.join(tmpdir(), 'store-client-'));
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'index.html'), PAGE);
  writeFileSync(path.join(dir, 'sw.js'), '// service worker');
  writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  app = buildTestApp({}, { clientDir: dir });
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('store pages served by the API', () => {
  it.each(['/', '/products/blue-mug', '/admin/orders/ORD-1?tab=items', '/no-such-page'])(
    'answers %s with the store page, never cached blindly',
    async (url) => {
      const res = await request(app).get(url);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/html/);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.text).toBe(PAGE);
    },
  );

  it('caches hashed assets for a year and has browsers recheck other files', async () => {
    const asset = await request(app).get('/assets/index-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const page = await request(app).get('/index.html');
    expect(page.headers['cache-control']).toBe('public, max-age=0');

    const worker = await request(app).get('/sw.js');
    expect(worker.status).toBe(200);
    expect(worker.headers['content-type']).toMatch(/javascript/);
    expect(worker.headers['cache-control']).toBe('no-cache');
  });

  it.each(['/api', '/api/v1/does-not-exist', '/assets/index-old.js', '/uploads/x', '/gone.png'])(
    'answers %s with a JSON 404, not the store page',
    async (url) => {
      const res = await request(app).get(url);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    },
  );

  it('answers only reads with the store page', async () => {
    expect((await request(app).post('/products')).status).toBe(404);
    expect((await request(app).head('/products')).status).toBe(200);
  });

  it('still answers the API, with the API headers', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['content-security-policy']).not.toContain('cloudinary');
  });
});

describe('page security headers', () => {
  it('are sent with pages', async () => {
    const res = await request(app).get('/');

    for (const [name, value] of Object.entries(PAGE_HEADERS)) {
      expect(res.headers[name.toLowerCase()]).toBe(value);
    }
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('match client/vercel.json, so every host protects pages the same way', () => {
    const file = new URL('../../client/vercel.json', import.meta.url);
    const { headers } = JSON.parse(readFileSync(file, 'utf8'));
    const forPages = headers.find((rule) => rule.source === '/(.*)').headers;

    expect(PAGE_HEADERS).toEqual(Object.fromEntries(forPages.map((h) => [h.key, h.value])));
  });
});

describe('without a client build', () => {
  it('stays an API-only service', async () => {
    expect(findClientBuild(path.join(dir, 'missing'))).toBeUndefined();
    expect(findClientBuild(dir)).toBe(dir);

    const res = await request(buildTestApp()).get('/');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
