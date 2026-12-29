import { execFile, fork } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const CLIENT_DIR = path.join(ROOT, 'client');
// Separate from client/dist, so a test build never ends up being served as the real one.
const BUILD_DIR = path.join(ROOT, 'tests/e2e/dist');
const START_TIMEOUT_MS = 120_000;

async function buildClient() {
  const vitePackage = createRequire(path.join(CLIENT_DIR, 'package.json')).resolve(
    'vite/package.json',
  );
  const vite = path.join(path.dirname(vitePackage), 'bin/vite.js');
  await promisify(execFile)(
    process.execPath,
    [vite, 'build', '--outDir', BUILD_DIR, '--emptyOutDir', '--logLevel', 'warn'],
    {
      cwd: CLIENT_DIR,
      // These win over a developer's client/.env, which may name the live API.
      env: {
        ...process.env,
        NODE_ENV: 'production',
        VITE_API_BASE_URL: '/api/v1',
        VITE_APP_NAME: 'My Online Store',
      },
    },
  );
}

/** Starts server.js and resolves once it accepts requests. */
function startServer() {
  const child = fork(path.join(import.meta.dirname, 'server.js'), [BUILD_DIR], {
    cwd: ROOT,
    execArgv: [],
    // Selects the cheap password hashing of the API tests (server/src/modules/auth/password.js).
    env: { ...process.env, NODE_ENV: 'test' },
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('The E2E server did not start in time.'));
    }, START_TIMEOUT_MS);
    child.once('message', () => {
      clearTimeout(timer);
      resolve(child);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`The E2E server stopped while starting (exit code ${code}).`));
    });
  });
}

export default async function globalSetup() {
  // Both take a few seconds and do not depend on each other.
  const [server] = await Promise.all([startServer(), buildClient()]);

  return async () => {
    if (server.exitCode !== null) return;
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    // A message rather than a signal: Windows would kill it before MongoDB is cleaned up.
    server.send('stop');
    await stopped;
  };
}
