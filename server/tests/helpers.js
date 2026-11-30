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
    ACCESS_TOKEN_SECRET: 'test-access-token-secret-that-is-long-enough',
    IP_HASH_SECRET: 'test-ip-hash-secret-that-is-also-long-enough',
    ...overrides,
  });
}

export function silentLogger() {
  return pino({ level: 'silent' });
}

/** Email service that records messages instead of sending them. */
export function capturingEmailService() {
  const sent = [];
  return {
    sent,
    async send(message) {
      sent.push(message);
    },
  };
}

export function buildTestApp(envOverrides, { emailService, rateLimits } = {}) {
  return createApp({
    config: testConfig(envOverrides),
    logger: silentLogger(),
    emailService: emailService ?? capturingEmailService(),
    rateLimits,
  });
}
