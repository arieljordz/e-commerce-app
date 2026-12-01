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
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        CLIENT_ORIGIN: 'https://shop.example',
        APP_URL: 'https://shop.example/',
      }),
    ).toMatchObject({ appUrl: 'https://shop.example', cookieSecure: true });
  });

  it('reduces CLIENT_ORIGIN entries to the origin browsers send', () => {
    const config = loadEnv({
      ...base,
      CLIENT_ORIGIN:
        ' https://shop.example/ ,https://shop.example,https://admin.example:8443/login?x=1',
    });
    expect(config.clientOrigins).toEqual(['https://shop.example', 'https://admin.example:8443']);
    expect(config.appUrl).toBe('https://shop.example');
  });

  it('rejects CLIENT_ORIGIN entries that are not http(s) URLs', () => {
    expect(() => loadEnv({ ...base, CLIENT_ORIGIN: 'shop.example' })).toThrow(/CLIENT_ORIGIN/);
    expect(() => loadEnv({ ...base, CLIENT_ORIGIN: 'mailto:owner@shop.example' })).toThrow(
      /CLIENT_ORIGIN/,
    );
  });

  it('requires https origins in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      'CLIENT_ORIGIN: must use https:// in production',
    );
  });

  it('validates SMTP email settings without echoing secrets', () => {
    let message = '';
    try {
      loadEnv({
        ...base,
        EMAIL_PROVIDER: 'smtp',
        SMTP_USER: 'mailer',
        SMTP_PASS: 'hunter2-secret',
      });
    } catch (err) {
      message = err.message;
    }
    expect(message).toContain('SMTP_HOST: required when EMAIL_PROVIDER=smtp');
    expect(message).toContain('EMAIL_FROM: required when EMAIL_PROVIDER=smtp');
    expect(message).not.toContain('hunter2-secret');

    const smtp = {
      ...base,
      EMAIL_PROVIDER: 'smtp',
      SMTP_HOST: 'smtp.example',
      EMAIL_FROM: 'Shop <shop@example.com>',
    };
    expect(() => loadEnv({ ...smtp, SMTP_USER: 'mailer' })).toThrow('SMTP_USER and SMTP_PASS');
    expect(loadEnv({ ...smtp, SMTP_PORT: '465', SMTP_SECURE: 'true' }).email).toMatchObject({
      orderUpdates: true,
      smtp: { host: 'smtp.example', port: 465, secure: true, from: 'Shop <shop@example.com>' },
    });
    expect(loadEnv({ ...smtp, EMAIL_ORDER_UPDATES: 'false' }).email.orderUpdates).toBe(false);
    expect(loadEnv(base).email.orderUpdates).toBe(false);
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
