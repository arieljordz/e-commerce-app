import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const base = {
  CLIENT_ORIGIN: 'http://localhost:5173',
  MONGODB_URI: 'mongodb+srv://user:topsecret@cluster.example.mongodb.net/db',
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

  it('requires MONGODB_URI and CLIENT_ORIGIN', () => {
    expect(() => loadEnv({})).toThrow(/CLIENT_ORIGIN/);
    expect(() => loadEnv({})).toThrow(/MONGODB_URI/);
  });
});
