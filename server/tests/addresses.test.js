import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp } from './helpers.js';
import { adminAgent, customerAgent } from './catalogFixtures.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';

useTestDatabase();

const addressBody = (overrides = {}) => ({
  recipientName: 'Juan Dela Cruz',
  phone: '0917 123 4567',
  line1: '123 Rizal St.',
  barangay: 'Poblacion',
  city: 'Makati',
  province: 'Metro Manila',
  region: 'NCR',
  postalCode: '1210',
  ...overrides,
});

describe('address book', () => {
  it('is customer-only and scoped to the owner', async () => {
    const app = buildTestApp();
    expect((await request(app).get('/api/v1/me/addresses')).status).toBe(401);
    const admin = await adminAgent(app);
    expect((await admin.get('/api/v1/me/addresses')).status).toBe(403);

    const customer = await customerAgent(app);
    const created = await customer.post('/api/v1/me/addresses').send(addressBody());
    const other = await customerAgent(app);
    expect((await other.get('/api/v1/me/addresses')).body.data).toEqual([]);
    const id = created.body.data.id;
    expect((await other.patch(`/api/v1/me/addresses/${id}`).send({ city: 'X' })).status).toBe(404);
    expect((await other.delete(`/api/v1/me/addresses/${id}`)).status).toBe(404);
  });

  it('validates and normalizes fields', async () => {
    const customer = await customerAgent(buildTestApp());
    const bad = await customer
      .post('/api/v1/me/addresses')
      .send(addressBody({ phone: '12345', postalCode: '12' }));
    expect(bad.status).toBe(400);
    const paths = bad.body.error.details.map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['phone', 'postalCode']));

    const ok = await customer
      .post('/api/v1/me/addresses')
      .send(addressBody({ label: '', line2: '  ' }));
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({
      phone: '09171234567',
      label: null,
      line2: null,
      countryCode: 'PH',
      isDefault: true,
    });
  });

  it('keeps exactly one default and promotes another when the default is deleted', async () => {
    const customer = await customerAgent(buildTestApp());
    const first = (await customer.post('/api/v1/me/addresses').send(addressBody())).body.data;
    const second = (
      await customer.post('/api/v1/me/addresses').send(addressBody({ label: 'Office' }))
    ).body.data;
    expect(first.isDefault).toBe(true);
    expect(second.isDefault).toBe(false);

    const list = await customer.post(`/api/v1/me/addresses/${second.id}/default`);
    expect(list.body.data.map((a) => [a.id, a.isDefault])).toEqual([
      [second.id, true],
      [first.id, false],
    ]);

    const third = (
      await customer.post('/api/v1/me/addresses').send(addressBody({ isDefault: true }))
    ).body.data;
    expect(third.isDefault).toBe(true);
    let all = (await customer.get('/api/v1/me/addresses')).body.data;
    expect(all.filter((a) => a.isDefault).map((a) => a.id)).toEqual([third.id]);

    expect((await customer.delete(`/api/v1/me/addresses/${third.id}`)).status).toBe(204);
    all = (await customer.get('/api/v1/me/addresses')).body.data;
    expect(all).toHaveLength(2);
    expect(all.filter((a) => a.isDefault)).toHaveLength(1);
  });

  it('updates fields and clears optional ones', async () => {
    const customer = await customerAgent(buildTestApp());
    const { id } = (
      await customer.post('/api/v1/me/addresses').send(addressBody({ line2: 'Unit 5' }))
    ).body.data;
    const res = await customer
      .patch(`/api/v1/me/addresses/${id}`)
      .send({ city: 'Taguig', line2: null });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ city: 'Taguig', line2: null });
    expect((await customer.patch(`/api/v1/me/addresses/${id}`).send({})).status).toBe(400);
  });

  it('allows at most 10 addresses', async () => {
    const customer = await customerAgent(buildTestApp());
    for (let i = 0; i < 10; i += 1) {
      expect((await customer.post('/api/v1/me/addresses').send(addressBody())).status).toBe(201);
    }
    const res = await customer.post('/api/v1/me/addresses').send(addressBody());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ADDRESS_LIMIT');
  });
});

describe('store settings', () => {
  it('returns defaults, updates with a version check and audits the change', async () => {
    const app = buildTestApp();
    const admin = await adminAgent(app);
    const customer = await customerAgent(app);
    expect((await customer.get('/api/v1/admin/store-settings')).status).toBe(403);

    const initial = (await admin.get('/api/v1/admin/store-settings')).body.data;
    expect(initial).toMatchObject({
      shippingFeeCentavos: 0,
      freeShippingThresholdCentavos: null,
      codEnabled: true,
      codMaxOrderTotalCentavos: 500000,
      onlinePaymentEnabled: false,
      version: 0,
    });

    const res = await admin.patch('/api/v1/admin/store-settings').send({
      version: 0,
      shippingFeeCentavos: 15000,
      freeShippingThresholdCentavos: 300000,
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      shippingFeeCentavos: 15000,
      freeShippingThresholdCentavos: 300000,
      version: 1,
    });

    const stale = await admin
      .patch('/api/v1/admin/store-settings')
      .send({ version: 0, shippingFeeCentavos: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    const audit = await AuditLog.findOne({ action: 'settings.updated' }).lean();
    expect(audit.changes).toMatchObject({
      before: { shippingFeeCentavos: 0, freeShippingThresholdCentavos: null },
      after: { shippingFeeCentavos: 15000, freeShippingThresholdCentavos: 300000 },
    });

    const invalid = await admin
      .patch('/api/v1/admin/store-settings')
      .send({ version: 1, shippingFeeCentavos: 12.5 });
    expect(invalid.status).toBe(400);
  });
});
