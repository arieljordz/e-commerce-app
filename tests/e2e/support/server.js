// The real API and the built store on one address, as in production (ADR-025), on an in-memory
// MongoDB replica set. Started by globalSetup.js. All configuration is written here, never taken
// from server/.env or the environment, so it can only ever reach its own database.
import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import pino from 'pino';
import { createApp } from '../../../server/src/app.js';
import { loadEnv } from '../../../server/src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../../../server/src/database/connect.js';
import { models } from '../../../server/src/database/models.js';
import { StoreSettings } from '../../../server/src/modules/settings/storeSettings.model.js';
import { ADMIN, BASE_URL, E2E_PORT, SHIPPING_FEE_CENTAVOS } from './constants.js';

const [clientDir] = process.argv.slice(2);
const logger = pino({ level: 'error' });

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  // A cold start on a busy Windows machine can exceed the 10 s default.
  instanceOpts: [{ launchTimeout: 60_000 }],
});

const config = loadEnv({
  NODE_ENV: 'test',
  PORT: String(E2E_PORT),
  CLIENT_ORIGIN: BASE_URL,
  MONGODB_URI: replSet.getUri('e2e'),
  LOG_LEVEL: 'error',
  ACCESS_TOKEN_SECRET: 'e2e-access-token-secret-that-is-long-enough',
  IP_HASH_SECRET: 'e2e-ip-hash-secret-that-is-also-long-enough',
  PAYMENT_PROVIDER: 'sandbox',
});

// Uploaded images become data: URLs, so pages show them without a storage service.
const storage = {
  provider: 'memory',
  async upload(buffer, { extension }) {
    return {
      publicId: `e2e/${randomUUID()}.${extension}`,
      url: `data:image/${extension};base64,${buffer.toString('base64')}`,
    };
  },
  async remove() {},
};

// Every test comes from one IP address. The real limits are tested in rateLimits.test.js.
const unlimited = { windowMs: 60_000, limit: 100_000 };
const rateLimits = { register: unlimited, refresh: unlimited, api: unlimited };

await connectDatabase({ uri: config.mongodbUri, isProduction: false, logger });
// Unique indexes must exist before anything relies on them.
await Promise.all(models.map((model) => model.init()));

const app = createApp({
  config,
  logger,
  clientDir,
  storage,
  rateLimits,
  emailService: { async send() {} },
});

await app.locals.services.usersService.createAdmin(ADMIN, { actor: { type: 'cli' } });
await StoreSettings.create({
  shippingFeeCentavos: SHIPPING_FEE_CENTAVOS,
  onlinePaymentEnabled: true,
});

const server = app.listen(E2E_PORT, (err) => {
  if (err) {
    console.error(`The E2E server could not listen on port ${E2E_PORT}: ${err.message}`);
    stop(1);
    return;
  }
  process.send('ready');
});

let stopping = false;
async function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections();
  await disconnectDatabase();
  await replSet.stop();
  process.exit(exitCode);
}

process.on('message', (message) => message === 'stop' && stop());
// The test runner went away (e.g. Ctrl+C): do not leave MongoDB running.
process.on('disconnect', () => stop());
