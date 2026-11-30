import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { validate } from '../src/middleware/validate.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { ApiError } from '../src/utils/ApiError.js';
import { requireRole } from '../src/middleware/authenticate.js';

function appWith(register) {
  const app = express();
  app.use(express.json());
  register(app);
  app.use(errorHandler);
  return app;
}

describe('validate middleware', () => {
  const app = appWith((a) =>
    a.post(
      '/items',
      validate({ body: z.object({ name: z.string().min(1), quantity: z.number().int().min(1) }) }),
      (req, res) => res.json({ data: req.validated.body }),
    ),
  );

  it('passes parsed data and strips unknown fields', async () => {
    const res = await request(app)
      .post('/items')
      .send({ name: 'Mug', quantity: 2, role: 'admin', priceCentavos: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ name: 'Mug', quantity: 2 });
  });

  it('rejects invalid input with VALIDATION_ERROR details', async () => {
    const res = await request(app).post('/items').send({ name: '', quantity: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual(['name', 'quantity']);
  });
});

describe('requireRole', () => {
  const appAs = (user) =>
    appWith((a) =>
      a.get(
        '/admin-only',
        (req, _res, next) => {
          req.user = user;
          next();
        },
        requireRole('admin'),
        (_req, res) => res.json({ data: 'ok' }),
      ),
    );

  it('allows admins, forbids customers and rejects anonymous requests', async () => {
    expect((await request(appAs({ role: 'admin' })).get('/admin-only')).status).toBe(200);

    const customer = await request(appAs({ role: 'customer' })).get('/admin-only');
    expect(customer.status).toBe(403);
    expect(customer.body.error.code).toBe('FORBIDDEN');

    expect((await request(appAs(undefined)).get('/admin-only')).status).toBe(401);
  });
});

describe('errorHandler', () => {
  it('passes ApiError status, code and message through', async () => {
    const app = appWith((a) =>
      a.get('/x', () => {
        throw ApiError.conflict('OUT_OF_STOCK', 'Not enough stock', { sku: 'MUG-01' });
      }),
    );
    const res = await request(app).get('/x');

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'OUT_OF_STOCK',
      message: 'Not enough stock',
      details: { sku: 'MUG-01' },
    });
  });

  it('hides the message of unexpected errors', async () => {
    const app = appWith((a) =>
      a.get('/x', async () => {
        throw new Error('connection string mongodb://user:secret@host leaked');
      }),
    );
    const res = await request(app).get('/x');

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
