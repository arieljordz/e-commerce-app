import pino from 'pino';
import { loadEnv } from '../src/config/env.js';
import { createApp } from '../src/app.js';

export const ALLOWED_ORIGIN = 'http://localhost:5173';

export function testConfig(overrides = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    CLIENT_ORIGIN: ALLOWED_ORIGIN,
    MONGODB_URI: 'mongodb://127.0.0.1:27017/test-not-connected',
    LOG_LEVEL: 'silent',
    ...overrides,
  });
}

export function silentLogger() {
  return pino({ level: 'silent' });
}

export function buildTestApp(overrides) {
  return createApp({ config: testConfig(overrides), logger: silentLogger() });
}
