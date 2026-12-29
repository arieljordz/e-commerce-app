import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './database/connect.js';
import { createApp } from './app.js';
import { findClientBuild } from './middleware/clientApp.js';

let config;
try {
  config = loadEnv();
} catch (err) {
  // Logger level isn't known yet; the message lists variable names only, never values.
  console.error(err.message);
  process.exit(1);
}

const logger = createLogger({ level: config.logLevel });

try {
  await connectDatabase({ uri: config.mongodbUri, isProduction: config.isProduction, logger });
} catch (err) {
  logger.fatal({ err: { name: err.name, message: err.message } }, 'Could not connect to MongoDB');
  process.exit(1);
}

// Production only: locally, an old client/dist would hide what the Vite dev server shows.
const clientDir = config.isProduction ? findClientBuild() : undefined;
logger.info(clientDir ? 'Serving the store and the API' : 'Serving the API only');

const app = createApp({ config, logger, clientDir });

// Checks the email provider once; a failure is logged but does not stop the API.
if (config.emailProvider === 'console' && config.isProduction) {
  logger.warn('EMAIL_PROVIDER=console: password reset and order emails are not sent');
} else {
  app.locals.services.emailService
    .verify?.()
    .then((ok) => ok && logger.info({ provider: config.emailProvider }, 'Email provider ready'));
}
const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'API listening');
});

// Cancels online orders whose payment hold has ended (after checking the gateway).
// Every step is a conditional update, so overlapping runs or instances are safe.
const EXPIRY_INTERVAL_MS = 60_000;
let expiryRunning = false;
const expiryTimer = setInterval(async () => {
  if (expiryRunning) return;
  expiryRunning = true;
  try {
    const { expired } = await app.locals.services.paymentsService.expireDueOrders();
    if (expired) logger.info({ expired }, 'Expired unpaid online orders');
  } catch (err) {
    logger.error({ err }, 'Payment expiry job failed');
  } finally {
    expiryRunning = false;
  }
}, EXPIRY_INTERVAL_MS);
expiryTimer.unref();

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  clearInterval(expiryTimer);

  const forceExit = setTimeout(() => process.exit(1), 10_000);
  forceExit.unref();

  server.close(async () => {
    await disconnectDatabase().catch((err) => logger.error({ err }, 'Error closing MongoDB'));
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection');
  shutdown('unhandledRejection');
});
