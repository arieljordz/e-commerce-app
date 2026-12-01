import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp } from './helpers.js';
import { customerAgent } from './catalogFixtures.js';

useTestDatabase();

describe('rate limits', () => {
  it('limits checkout previews per customer (voucher guessing)', async () => {
    const app = buildTestApp(undefined, {
      rateLimits: { checkout: { windowMs: 60_000, limit: 2 } },
    });
    const alice = await customerAgent(app);
    const bob = await customerAgent(app);
    const preview = (agent, code) =>
      agent.post('/api/v1/checkout/preview').send({ voucherCode: code });
    expect((await preview(alice, 'GUESS001')).status).toBe(200);
    expect((await preview(alice, 'GUESS002')).status).toBe(200);
    const limited = await preview(alice, 'GUESS003');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    // Another customer has their own budget.
    expect((await preview(bob, 'GUESS001')).status).toBe(200);
  });

  it('limits order placement and review submission per customer', async () => {
    const app = buildTestApp(undefined, {
      rateLimits: {
        placeOrder: { windowMs: 60_000, limit: 1 },
        review: { windowMs: 60_000, limit: 1 },
      },
    });
    const agent = await customerAgent(app);
    // Invalid bodies still count: the limiter runs before validation.
    expect((await agent.post('/api/v1/orders').send({})).status).toBe(400);
    expect((await agent.post('/api/v1/orders').send({})).status).toBe(429);
    const productId = '0123456789abcdef01234567';
    expect((await agent.post(`/api/v1/products/${productId}/reviews`).send({})).status).toBe(400);
    expect((await agent.post(`/api/v1/products/${productId}/reviews`).send({})).status).toBe(429);
  });

  it('applies a per-IP ceiling to the API but never to health checks', async () => {
    const app = buildTestApp(undefined, { rateLimits: { api: { windowMs: 60_000, limit: 2 } } });
    expect((await request(app).get('/api/v1/categories')).status).toBe(200);
    expect((await request(app).get('/api/v1/categories')).status).toBe(200);
    expect((await request(app).get('/api/v1/categories')).status).toBe(429);
    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).get('/api/v1/health')).status).toBe(200);
    }
  });
  it('limits webhook floods per IP', async () => {
    const app = buildTestApp(undefined, {
      rateLimits: { webhook: { windowMs: 60_000, limit: 1 } },
    });
    const hook = () =>
      request(app)
        .post('/api/v1/payments/webhooks/paymongo')
        .set('Content-Type', 'application/json')
        .send('{}');
    expect((await hook()).status).not.toBe(429);
    expect((await hook()).status).toBe(429);
  });
});
