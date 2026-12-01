import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { ALLOWED_ORIGIN, buildTestApp, capturingEmailService } from './helpers.js';
import { User } from '../src/modules/users/user.model.js';
import { Session } from '../src/modules/auth/session.model.js';
import { PasswordResetToken } from '../src/modules/auth/passwordResetToken.model.js';
import { ROTATION_GRACE_MS } from '../src/modules/auth/auth.service.js';

useTestDatabase();

const NO_LIMITS = {
  login: { windowMs: 60_000, limit: 1000 },
  register: { windowMs: 60_000, limit: 1000 },
  passwordReset: { windowMs: 60_000, limit: 1000 },
  passwordChange: { windowMs: 60_000, limit: 1000 },
  refresh: { windowMs: 60_000, limit: 1000 },
};

const customer = {
  name: 'Juan Dela Cruz',
  email: 'juan@example.com',
  password: 'correct horse battery',
  privacyConsent: true,
};

function setup({ rateLimits = NO_LIMITS, env } = {}) {
  const emailService = capturingEmailService();
  const app = buildTestApp(env, { emailService, rateLimits });
  return { app, emailService };
}

function cookieHeader(res, name) {
  return (res.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${name}=`));
}

function cookieValue(res, name) {
  return cookieHeader(res, name)
    ?.split(';')[0]
    .slice(name.length + 1);
}

async function registerAgent(app, body = customer) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send(body);
  expect(res.status).toBe(201);
  return { agent, res };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('POST /auth/register', () => {
  it('creates a customer, signs them in with HttpOnly SameSite=Lax cookies and hides the hash', async () => {
    const { app } = setup();
    const { res } = await registerAgent(app);

    expect(res.body.data.user).toMatchObject({
      name: customer.name,
      email: customer.email,
      role: 'customer',
      phone: null,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);

    const access = cookieHeader(res, 'access_token');
    const refresh = cookieHeader(res, 'refresh_token');
    expect(access).toMatch(/HttpOnly/);
    expect(access).toMatch(/SameSite=Lax/);
    expect(access).toMatch(/Path=\//);
    expect(refresh).toMatch(/HttpOnly/);
    expect(refresh).toMatch(/Path=\/api\/v1\/auth/);

    const stored = await User.findOne({ email: customer.email }).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.privacyConsentAt).toBeInstanceOf(Date);
    expect(await Session.countDocuments({ userId: stored._id })).toBe(1);
  });

  it('normalizes email and rejects a duplicate with EMAIL_TAKEN', async () => {
    const { app } = setup();
    await registerAgent(app, { ...customer, email: '  JUAN@Example.com ' });

    const res = await request(app).post('/api/v1/auth/register').send(customer);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('ignores a role in the request body (no mass assignment)', async () => {
    const { app } = setup();
    const { res } = await registerAgent(app, { ...customer, role: 'admin', isActive: false });
    expect(res.body.data.user.role).toBe('customer');
    expect((await User.findOne({ email: customer.email })).isActive).toBe(true);
  });

  it('validates password length and privacy consent', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...customer, password: 'short', privacyConsent: false });

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual([
      'password',
      'privacyConsent',
    ]);
  });
});

describe('POST /auth/login', () => {
  it('signs in with correct credentials', async () => {
    const { app } = setup();
    await registerAgent(app);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'Juan@example.com', password: customer.password });
    expect(res.status).toBe(200);
    expect(cookieValue(res, 'access_token')).toBeTruthy();
    expect((await User.findOne({ email: customer.email })).lastLoginAt).toBeInstanceOf(Date);
  });

  it('answers wrong password, unknown email and deactivated account identically', async () => {
    const { app } = setup();
    await registerAgent(app);
    await registerAgent(app, { ...customer, email: 'off@example.com' });
    await User.updateOne({ email: 'off@example.com' }, { isActive: false });

    const attempts = await Promise.all([
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: customer.email, password: 'wrong pass' }),
      request(app).post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'x' }),
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'off@example.com', password: customer.password }),
    ]);
    for (const res of attempts) {
      expect(res.status).toBe(401);
      expect(res.body.error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect email or password',
      });
      expect(cookieHeader(res, 'access_token')).toBeUndefined();
    }
  });

  it('rate-limits repeated failures for the same email (default limits)', async () => {
    const { app } = setup({ rateLimits: {} });
    const attempt = () =>
      request(app).post('/api/v1/auth/login').send({ email: customer.email, password: 'nope' });

    for (let i = 0; i < 5; i += 1) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('GET /auth/me (authenticate middleware)', () => {
  it('requires a valid access token', async () => {
    const { app } = setup();
    const { agent } = await registerAgent(app);

    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    const tampered = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', 'access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bad');
    expect(tampered.status).toBe(401);

    const me = await agent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(customer.email);
  });

  it('rejects a deactivated user immediately, even with a valid token', async () => {
    const { app } = setup();
    const { agent } = await registerAgent(app);
    await User.updateOne({ email: customer.email }, { isActive: false });

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });
});

describe('POST /auth/refresh', () => {
  it('rotates the refresh token and keeps the absolute expiry', async () => {
    const { app } = setup();
    const { agent, res: registered } = await registerAgent(app);
    const firstRefresh = cookieValue(registered, 'refresh_token');
    const [original] = await Session.find();

    const res = await agent.post('/api/v1/auth/refresh');
    expect(res.status).toBe(204);
    const secondRefresh = cookieValue(res, 'refresh_token');
    expect(secondRefresh).toBeTruthy();
    expect(secondRefresh).not.toBe(firstRefresh);

    const sessions = await Session.find().sort({ createdAt: 1 });
    expect(sessions).toHaveLength(2);
    expect(sessions[0].replacedAt).toBeInstanceOf(Date);
    expect(sessions[1].familyId).toBe(original.familyId);
    expect(sessions[1].expiresAt.getTime()).toBe(original.expiresAt.getTime());
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);
  });

  it('treats an old token inside the grace window as a concurrent refresh, not theft', async () => {
    const { app } = setup();
    const { agent, res: registered } = await registerAgent(app);
    const oldToken = cookieValue(registered, 'refresh_token');
    await agent.post('/api/v1/auth/refresh');

    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${oldToken}`);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('SESSION_ROTATED');
    expect(await Session.countDocuments({ revokedAt: { $exists: true } })).toBe(0);
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(204);
  });

  it('revokes the whole session family when an old token is replayed after the grace window', async () => {
    const { app } = setup();
    const { agent, res: registered } = await registerAgent(app);
    const oldToken = cookieValue(registered, 'refresh_token');
    await agent.post('/api/v1/auth/refresh');

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + ROTATION_GRACE_MS + 1000);

    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${oldToken}`);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('UNAUTHORIZED');

    // The legitimate user's newer token is revoked too.
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(401);
  });

  it('rejects a missing or unknown token and clears cookies', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=not-a-real-token');
    expect(res.status).toBe(401);
    expect(cookieHeader(res, 'refresh_token')).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('POST /auth/logout', () => {
  it('revokes the session and clears cookies', async () => {
    const { app } = setup();
    const { agent, res: registered } = await registerAgent(app);
    const token = cookieValue(registered, 'refresh_token');

    const res = await agent.post('/api/v1/auth/logout');
    expect(res.status).toBe(204);
    expect(cookieHeader(res, 'access_token')).toMatch(/Expires=Thu, 01 Jan 1970/);

    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${token}`);
    expect(reuse.status).toBe(401);
  });
});

describe('password reset', () => {
  it('answers 202 for any email and only emails existing accounts', async () => {
    const { app, emailService } = setup();
    await registerAgent(app);

    const unknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@example.com' });
    const known = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: customer.email });

    expect(unknown.status).toBe(202);
    expect(known.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    await vi.waitFor(() => expect(emailService.sent).toHaveLength(1));
    expect(emailService.sent[0].to).toBe(customer.email);
    expect(emailService.sent[0].text).toMatch(/http:\/\/localhost:5173\/reset-password#token=/);
  });

  it('resets the password once, signs out everywhere and invalidates old access tokens', async () => {
    const { app, emailService } = setup();
    const { agent } = await registerAgent(app);
    await request(app).post('/api/v1/auth/forgot-password').send({ email: customer.email });
    await vi.waitFor(() => expect(emailService.sent).toHaveLength(1));
    const token = emailService.sent[0].text.match(/#token=([\w-]+)/)[1];

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'a brand new password' });
    expect(reset.status).toBe(204);

    const again = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'another new password' });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('RESET_TOKEN_INVALID');

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    expect((await agent.post('/api/v1/auth/refresh')).status).toBe(401);

    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: customer.email, password: customer.password });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: customer.email, password: 'a brand new password' });
    expect(newLogin.status).toBe(200);
  });

  it('rejects an expired token', async () => {
    const { app, emailService } = setup();
    await registerAgent(app);
    await request(app).post('/api/v1/auth/forgot-password').send({ email: customer.email });
    await vi.waitFor(() => expect(emailService.sent).toHaveLength(1));
    const token = emailService.sent[0].text.match(/#token=([\w-]+)/)[1];
    await PasswordResetToken.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'a brand new password' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('RESET_TOKEN_INVALID');
  });
});

describe('production cookie flags', () => {
  it('marks auth cookies Secure in production', async () => {
    const { app } = setup({
      env: { NODE_ENV: 'production', CLIENT_ORIGIN: 'https://shop.example' },
    });
    const res = await request(app).post('/api/v1/auth/register').send(customer);

    expect(res.status).toBe(201);
    expect(cookieHeader(res, 'access_token')).toMatch(/Secure/);
    expect(cookieHeader(res, 'refresh_token')).toMatch(/Secure/);
  });
});

describe('origin check (CSRF defence)', () => {
  it('blocks state-changing requests from other origins or cross-site contexts', async () => {
    const { app } = setup();
    const login = () => request(app).post('/api/v1/auth/login');

    const evil = await login().set('Origin', 'https://evil.example').send(customer);
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe('FORBIDDEN');

    const crossSite = await login().set('Sec-Fetch-Site', 'cross-site').send(customer);
    expect(crossSite.status).toBe(403);

    const allowed = await login().set('Origin', ALLOWED_ORIGIN).send(customer);
    expect(allowed.status).toBe(401); // reached the handler (no such account)
  });

  it('accepts the browser origin when CLIENT_ORIGIN has a trailing slash', async () => {
    const { app } = setup({ env: { CLIENT_ORIGIN: `${ALLOWED_ORIGIN}/` } });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', ALLOWED_ORIGIN)
      .send(customer);
    expect(res.status).toBe(401); // passed the origin check (no such account)
  });
});
