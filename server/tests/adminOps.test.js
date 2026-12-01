import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { advance, placeOrder, shopper, storeSetup } from './orderFixtures.js';
import { customerAgent } from './catalogFixtures.js';
import { startOfManilaDay } from '../src/modules/admin/dashboard.service.js';
import { Session } from '../src/modules/auth/session.model.js';

useTestDatabase();

describe('dashboard', () => {
  it('summarises sales, work to do and stock', async () => {
    const { app, admin, variant } = await storeSetup({ stock: 6 });
    const a = await shopper(app, { variantId: variant.id, quantity: 2 });
    const b = await shopper(app, { variantId: variant.id, quantity: 1 });
    const first = (await placeOrder(a)).body.data.order;
    const second = (await placeOrder(b)).body.data.order;
    await b.post(`/api/v1/orders/${second.orderNumber}/cancel`).send({});
    await advance(admin, first.orderNumber, ['processing']);

    const { data } = (await admin.get('/api/v1/admin/dashboard')).body;
    expect(data).toMatchObject({
      today: { orders: 1, salesCentavos: 65000 },
      last7Days: { orders: 1, salesCentavos: 65000 },
      toProcess: 0,
      refundsPending: 0,
      unpaidCod: { count: 1, totalCentavos: 65000 },
      pendingReviews: 0,
    });
    expect(data.ordersByStatus).toMatchObject({ processing: 1, cancelled: 1, placed: 0 });
    // 4 left is at or below the default low-stock threshold.
    expect(data.lowStock.total).toBe(1);
    expect(data.lowStock.items[0]).toMatchObject({ stockOnHand: 4 });
  });

  it('starts the day at midnight Manila time', () => {
    expect(startOfManilaDay(new Date('2026-12-01T15:59:00Z')).toISOString()).toBe(
      '2026-11-30T16:00:00.000Z',
    );
    expect(startOfManilaDay(new Date('2026-12-01T16:00:00Z')).toISOString()).toBe(
      '2026-12-01T16:00:00.000Z',
    );
  });
});

describe('customers', () => {
  it('finds a customer with their orders and can deactivate them at once', async () => {
    const { app, admin, variant } = await storeSetup();
    const customer = await shopper(app, { variantId: variant.id });
    await placeOrder(customer);
    const me = (await customer.get('/api/v1/auth/me')).body.data.user;

    const list = await admin.get('/api/v1/admin/customers').query({ q: me.email.slice(0, 8) });
    expect(list.body.data).toEqual([
      expect.objectContaining({ id: me.id, orderCount: 1, totalSpentCentavos: 65000 }),
    ]);
    const detail = (await admin.get(`/api/v1/admin/customers/${me.id}`)).body.data;
    expect(detail.addresses).toHaveLength(1);
    expect(detail.recentOrders).toHaveLength(1);
    expect(detail).not.toHaveProperty('passwordHash');

    const off = await admin
      .post(`/api/v1/admin/customers/${me.id}/status`)
      .send({ isActive: false });
    expect(off.body.data.isActive).toBe(false);
    expect((await customer.get('/api/v1/orders')).status).toBe(401);
    expect(await Session.countDocuments({ userId: me.id, revokedAt: null })).toBe(0);

    // Admin accounts are not managed here.
    const adminId = (await admin.get('/api/v1/auth/me')).body.data.user.id;
    expect((await admin.get(`/api/v1/admin/customers/${adminId}`)).status).toBe(404);
  });
});

describe('admin accounts and audit log', () => {
  it('creates admins without promoting customers, and records it', async () => {
    const { app, admin } = await storeSetup();
    const created = await admin
      .post('/api/v1/admin/admins')
      .send({ name: 'Second Admin', email: 'ops@example.com', password: 'a long enough password' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ role: 'admin', email: 'ops@example.com' });
    expect(created.body.data).not.toHaveProperty('passwordHash');

    const customer = await customerAgent(app);
    const { email } = (await customer.get('/api/v1/auth/me')).body.data.user;
    const taken = await admin
      .post('/api/v1/admin/admins')
      .send({ name: 'X', email, password: 'a long enough password' });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('EMAIL_TAKEN');

    const admins = (await admin.get('/api/v1/admin/admins')).body.data;
    expect(admins.map((a) => a.email)).toContain('ops@example.com');

    const audit = await admin.get('/api/v1/admin/audit-logs').query({ action: 'admin.created' });
    expect(audit.body.data).toEqual([
      expect.objectContaining({ action: 'admin.created', entityType: 'user' }),
    ]);
    expect(audit.body.data[0]).not.toHaveProperty('ipHash');
    expect((await customer.get('/api/v1/admin/audit-logs')).status).toBe(403);
  });
});

describe('notifications', () => {
  it('lists, counts and marks notifications as read, only for their owner', async () => {
    const { app, admin, variant } = await storeSetup();
    const customer = await shopper(app, { variantId: variant.id });
    const { orderNumber } = (await placeOrder(customer)).body.data.order;
    await advance(admin, orderNumber, ['processing', 'packed']);

    const count = await customer.get('/api/v1/me/notifications/unread-count');
    expect(count.body.data.unreadCount).toBe(2);
    const [latest] = (await customer.get('/api/v1/me/notifications')).body.data;

    // Someone else's notification is not found.
    const stranger = await shopper(app);
    expect((await stranger.post(`/api/v1/me/notifications/${latest.id}/read`)).status).toBe(404);

    const read = await customer.post(`/api/v1/me/notifications/${latest.id}/read`);
    expect(read.body.data.readAt).not.toBeNull();
    const unread = await customer.get('/api/v1/me/notifications').query({ unread: 'true' });
    expect(unread.body.data).toHaveLength(1);
    expect(unread.body.meta.unreadCount).toBe(1);

    await customer.post('/api/v1/me/notifications/read-all');
    expect(
      (await customer.get('/api/v1/me/notifications/unread-count')).body.data.unreadCount,
    ).toBe(0);
    expect((await stranger.get('/api/v1/me/notifications')).body.data).toEqual([]);
  });
});
