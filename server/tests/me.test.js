import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp } from './helpers.js';
import { User } from '../src/modules/users/user.model.js';

useTestDatabase();

const customer = {
  name: 'Maria Clara',
  email: 'maria@example.com',
  password: 'original password',
  privacyConsent: true,
};

async function signedInAgent(app) {
  const agent = request.agent(app);
  expect((await agent.post('/api/v1/auth/register').send(customer)).status).toBe(201);
  return agent;
}

describe('PATCH /me', () => {
  it('requires authentication', async () => {
    const app = buildTestApp();
    expect((await request(app).patch('/api/v1/me').send({ name: 'X' })).status).toBe(401);
  });

  it('updates name and phone, normalizing the phone number', async () => {
    const app = buildTestApp();
    const agent = await signedInAgent(app);

    const res = await agent
      .patch('/api/v1/me')
      .send({ name: ' Maria C. ', phone: '0917 123 4567' });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ name: 'Maria C.', phone: '09171234567' });

    const cleared = await agent.patch('/api/v1/me').send({ phone: '' });
    expect(cleared.body.data.user.phone).toBeNull();
  });

  it('rejects an invalid phone and ignores fields it does not allow', async () => {
    const app = buildTestApp();
    const agent = await signedInAgent(app);

    const bad = await agent.patch('/api/v1/me').send({ phone: '12345' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].path).toBe('phone');

    const sneaky = await agent
      .patch('/api/v1/me')
      .send({ name: 'Maria', role: 'admin', email: 'x@example.com' });
    expect(sneaky.status).toBe(200);
    const stored = await User.findOne({ email: customer.email });
    expect(stored.role).toBe('customer');
  });
});

describe('POST /me/password', () => {
  it('rejects a wrong current password', async () => {
    const app = buildTestApp();
    const agent = await signedInAgent(app);

    const res = await agent
      .post('/api/v1/me/password')
      .send({ currentPassword: 'not it', newPassword: 'a new password' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_PASSWORD');
  });

  it('changes the password, keeps this session and signs out the others', async () => {
    const app = buildTestApp();
    const agent = await signedInAgent(app);
    const otherDevice = request.agent(app);
    await otherDevice
      .post('/api/v1/auth/login')
      .send({ email: customer.email, password: customer.password });

    const res = await agent
      .post('/api/v1/me/password')
      .send({ currentPassword: customer.password, newPassword: 'a new password' });
    expect(res.status).toBe(204);

    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(204);
    expect((await otherDevice.get('/api/v1/auth/me')).status).toBe(401);
    expect((await otherDevice.post('/api/v1/auth/refresh')).status).toBe(401);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: customer.email, password: 'a new password' });
    expect(login.status).toBe(200);
  });
});
