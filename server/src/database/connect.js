import mongoose from 'mongoose';

const READY_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

/**
 * Connects to MongoDB. In production, automatic index builds are disabled so
 * indexes are created through a controlled step (see docs/VERCEL_RENDER_DEPLOYMENT.md).
 */
export async function connectDatabase({ uri, isProduction, logger }) {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (err) => logger.error({ err }, 'MongoDB connection error'));

  await mongoose.connect(uri, {
    autoIndex: !isProduction,
    serverSelectionTimeoutMS: 10_000,
  });

  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}

export function databaseState() {
  return READY_STATES[mongoose.connection.readyState] ?? 'unknown';
}
