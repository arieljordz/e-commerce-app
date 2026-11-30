import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const base = {
  CLIENT_ORIGIN: 'http://localhost:5173',
  MONGODB_URI: 'mongodb+srv://user:topsecret@cluster.example.mongodb.net/db',
  ACCESS_TOKEN_SECRET: 'a'.repeat(32),
  IP_HASH_SECRET: 'b'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults and parses origin lists', () => {
    const config = loadEnv({ ...base, CLIENT_ORIGIN: 'http://a.test, https://b.test' });

    expect(config).toMatchObject({
      nodeEnv: 'development',
      isProduction: false,
      port: 5000,
      trustProxy: 0,
      logLevel: 'info',
      clientOrigins: ['http://a.test', 'https://b.test'],
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('fails listing variable names without leaking values', () => {
    let message = '';
    try {
      loadEnv({ ...base, MONGODB_URI: 'postgres://user:topsecret@host/db', PORT: 'abc' });
    } catch (err) {
      message = err.message;
    }

    expect(message).toContain('MONGODB_URI');
    expect(message).toContain('PORT');
    expect(message).not.toContain('topsecret');
  });

  it('derives appUrl and cookie security from the environment', () => {
    expect(loadEnv(base)).toMatchObject({
      appUrl: 'http://localhost:5173',
      cookieSecure: false,
      emailProvider: 'console',
    });
    expect(
      loadEnv({ ...base, NODE_ENV: 'production', APP_URL: 'https://shop.example/' }),
    ).toMatchObject({ appUrl: 'https://shop.example', cookieSecure: true });
  });

  it('rejects short secrets without echoing them', () => {
    let message = '';
    try {
      loadEnv({ ...base, ACCESS_TOKEN_SECRET: 'short-secret-value' });
    } catch (err) {
      message = err.message;
    }
    expect(message).toContain('ACCESS_TOKEN_SECRET: must be at least 32 characters');
    expect(message).not.toContain('short-secret-value');
  });

  it('requires MONGODB_URI and CLIENT_ORIGIN', () => {
    expect(() => loadEnv({})).toThrow(/CLIENT_ORIGIN/);
    expect(() => loadEnv({})).toThrow(/MONGODB_URI/);
  });
});
