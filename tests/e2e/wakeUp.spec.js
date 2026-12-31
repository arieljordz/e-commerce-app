/* global window -- inside page.evaluate() */
import http from 'node:http';
import { expect, test } from './support/fixtures.js';
import { E2E_PORT } from './support/constants.js';

// The other tests block the service worker; here it is what is being tested.
test.use({ serviceWorkers: 'allow' });

/**
 * A second address for the E2E store that can be stopped and started, as free hosting does,
 * without disturbing the tests that share the real server.
 */
async function createHosting() {
  let server;
  let port = 0;
  let build = '';
  const hosting = {
    async start() {
      server = http.createServer((req, res) => {
        const target = { port: E2E_PORT, path: req.url, method: req.method, headers: req.headers };
        const forward = http.request(target, (answer) => {
          if (req.url !== '/sw.js') {
            res.writeHead(answer.statusCode, answer.headers);
            answer.pipe(res);
            return;
          }
          // A changed worker is how a browser notices a new build.
          res.writeHead(answer.statusCode, {
            'Content-Type': answer.headers['content-type'],
            'Cache-Control': answer.headers['cache-control'],
          });
          answer.on('data', (chunk) => res.write(chunk));
          answer.on('end', () => res.end(build));
        });
        forward.on('error', () => res.destroy());
        req.pipe(forward);
      });
      await new Promise((resolve) => server.listen(port, 'localhost', resolve));
      port = server.address().port;
    },
    async stop() {
      if (!server?.listening) return;
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
    },
    deploy(name) {
      build = `\n// ${name}\n`;
    },
    get url() {
      return `http://localhost:${port}`;
    },
  };
  await hosting.start();
  return hosting;
}

let hosting;
test.beforeEach(async () => {
  hosting = await createHosting();
});
test.afterEach(() => hosting.stop());

/** First visit: waits until the worker has saved the build and controls the page. */
async function visitOnce(page) {
  await page.goto(hosting.url);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
      });
    }
  });
}

test('the store opens while the server is stopped, and continues when it starts @mobile', async ({
  page,
  store,
}) => {
  const product = await store.createProduct();
  await visitOnce(page);
  await hosting.stop();

  await page.goto(`${hosting.url}/products/${product.slug}`);
  const notice = page.getByText('Cannot reach the server. Trying again…');
  await expect(notice).toBeVisible();
  await expect(page.getByRole('link', { name: 'My Online Store' }).first()).toBeVisible();
  // The bar pushes the page down instead of covering it, and fits the screen.
  const bar = await notice.boundingBox();
  const header = await page.getByRole('banner').boundingBox();
  expect(bar.y + bar.height).toBeLessThanOrEqual(header.y);
  expect(
    await page.evaluate(() => window.document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize().width);

  let refreshed = false;
  page.on('framenavigated', () => {
    refreshed = true;
  });
  await hosting.start();
  await expect(page.getByRole('heading', { name: product.name, level: 1 })).toBeVisible();
  await expect(notice).toBeHidden();
  expect(refreshed).toBe(false);
});

test('only files of the build are saved, never API answers', async ({ page }) => {
  await visitOnce(page);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  const saved = await page.evaluate(async () => {
    const names = await window.caches.keys();
    const lists = await Promise.all(
      names.map(async (name) => (await window.caches.open(name)).keys()),
    );
    return { names, paths: lists.flat().map((request) => new URL(request.url).pathname) };
  });
  expect(saved.names).toEqual([expect.stringMatching(/^store-build-/)]);
  expect(saved.paths).toContain('/index.html');
  expect(saved.paths.filter((path) => path.startsWith('/api'))).toEqual([]);
});

test('a new version is offered and used after Reload', async ({ page }) => {
  await visitOnce(page);
  hosting.deploy('second build');
  await page.reload();
  await expect(page.getByText('A new version is ready.')).toBeVisible();

  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByText('A new version is ready.')).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return { waiting: Boolean(registration.waiting), active: registration.active?.state };
      }),
    )
    .toEqual({ waiting: false, active: 'activated' });
});
