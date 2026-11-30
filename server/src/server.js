import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './database/connect.js';
import { createApp } from './app.js';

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

const app = createApp({ config, logger });
const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'API listening');
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');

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
