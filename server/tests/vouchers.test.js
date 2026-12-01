import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { advance, placeOrder, previewFor, shopper, storeSetup } from './orderFixtures.js';
import { Voucher, VoucherUsage } from '../src/modules/vouchers/voucher.model.js';
import { Order } from '../src/modules/orders/order.model.js';
import { discountFor } from '../src/modules/vouchers/vouchers.service.js';

useTestDatabase();

const createVoucher = (admin, body) =>
  admin.post('/api/v1/admin/vouchers').send({ type: 'fixed', amountCentavos: 5000, ...body });

describe('voucher discount maths', () => {
  it('rounds percentages down, caps them, and never exceeds the subtotal', () => {
    expect(discountFor({ type: 'percentage', percentBasisPoints: 1000 }, 50001)).toBe(5000);
    expect(
      discountFor(
        { type: 'percentage', percentBasisPoints: 5000, maxDiscountCentavos: 10000 },
        50000,
      ),
    ).toBe(10000);
    expect(discountFor({ type: 'fixed', amountCentavos: 90000 }, 50000)).toBe(50000);
  });
});

describe('admin vouchers', () => {
  it('creates, validates and lists vouchers, with unique codes', async () => {
    const { admin } = await storeSetup();
    const res = await createVoucher(admin, { code: 'save50', description: '₱50 off' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'SAVE50', type: 'fixed', usageCount: 0 });

    expect((await createVoucher(admin, { code: 'SAVE50' })).body.error.code).toBe(
      'VOUCHER_CODE_TAKEN',
    );
    const bad = await admin
      .post('/api/v1/admin/vouchers')
      .send({ code: 'PCT', type: 'percentage' });
    expect(bad.status).toBe(400);
    const window = await createVoucher(admin, {
      code: 'WINDOW1',
      startsAt: '2026-12-10T00:00:00Z',
      endsAt: '2026-12-01T00:00:00Z',
    });
    expect(window.status).toBe(400);

    const list = await admin.get('/api/v1/admin/vouchers');
    expect(list.body.data.map((v) => v.code)).toEqual(['SAVE50']);
  });
});

describe('vouchers at checkout', () => {
  it('discounts the item subtotal, snapshots the voucher and counts the use', async () => {
    const { app, admin, variant } = await storeSetup();
    await createVoucher(admin, {
      code: 'TENOFF',
      type: 'percentage',
      percentBasisPoints: 1000,
      description: '10% off',
    });
    const customer = await shopper(app, { variantId: variant.id });

    const quote = (await previewFor(customer, { voucherCode: 'tenoff' })).body.data;
    expect(quote).toMatchObject({
      subtotalCentavos: 50000,
      discountCentavos: 5000,
      shippingFeeCentavos: 15000,
      totalCentavos: 60000,
      voucher: { code: 'TENOFF', description: '10% off', discountCentavos: 5000 },
      problems: [],
    });

    const placed = await placeOrder(customer, { voucherCode: 'TENOFF' });
    expect(placed.status).toBe(201);
    expect(placed.body.data.order).toMatchObject({
      discountCentavos: 5000,
      totalCentavos: 60000,
      voucher: { code: 'TENOFF', discountCentavos: 5000 },
    });
    const order = await Order.findOne().lean();
    expect(order.voucherSnapshot).toMatchObject({ code: 'TENOFF', percentBasisPoints: 1000 });
    expect(await Voucher.findOne({ code: 'TENOFF' }).lean()).toMatchObject({
      usageCount: 1,
      hasBeenUsed: true,
    });

    // Used once by this customer (per-user limit 1).
    await customer.post('/api/v1/cart/items').send({ variantId: variant.id, quantity: 1 });
    const again = (await previewFor(customer, { voucherCode: 'TENOFF' })).body.data;
    expect(again.problems.map((p) => p.code)).toEqual(['VOUCHER_LIMIT_REACHED']);
  });

  it('explains why a code cannot be used', async () => {
    const { app, admin, variant } = await storeSetup();
    await createVoucher(admin, { code: 'BIGSPEND', minSubtotalCentavos: 100000 });
    await createVoucher(admin, { code: 'OLDCODE', endsAt: '2020-01-01T00:00:00Z' });
    await createVoucher(admin, { code: 'LATER1', startsAt: '2999-01-01T00:00:00Z' });
    await createVoucher(admin, { code: 'OFFCODE', isActive: false });
    const customer = await shopper(app, { variantId: variant.id });
    const codeFor = async (voucherCode) =>
      (await previewFor(customer, { voucherCode })).body.data.problems[0]?.code;

    expect(await codeFor('NOPE1234')).toBe('VOUCHER_INVALID');
    expect(await codeFor('OFFCODE')).toBe('VOUCHER_INVALID');
    expect(await codeFor('BIGSPEND')).toBe('VOUCHER_MIN_SUBTOTAL');
    expect(await codeFor('OLDCODE')).toBe('VOUCHER_EXPIRED');
    expect(await codeFor('LATER1')).toBe('VOUCHER_NOT_STARTED');
    const refused = await placeOrder(customer, { voucherCode: 'BIGSPEND' });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('VOUCHER_MIN_SUBTOTAL');
  });

  it('never exceeds the total usage limit under concurrent orders', async () => {
    const { app, admin, variant } = await storeSetup({ stock: 50 });
    await createVoucher(admin, { code: 'ONLYONE', usageLimit: 1 });
    const shoppers = await Promise.all(
      [1, 2, 3].map(() => shopper(app, { variantId: variant.id, quantity: 1 })),
    );
    const results = await Promise.all(
      shoppers.map((s) => placeOrder(s, { voucherCode: 'ONLYONE' })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409).map((r) => r.body.error.code)).toEqual([
      'VOUCHER_LIMIT_REACHED',
      'VOUCHER_LIMIT_REACHED',
    ]);
    expect((await Voucher.findOne({ code: 'ONLYONE' }).lean()).usageCount).toBe(1);
  });

  it('gives the use back when the order is cancelled, and locks the terms once used', async () => {
    const { app, admin, variant } = await storeSetup();
    const voucher = (await createVoucher(admin, { code: 'COMEBACK', usageLimit: 5 })).body.data;
    const customer = await shopper(app, { variantId: variant.id });
    const placed = await placeOrder(customer, { voucherCode: 'COMEBACK' });

    const locked = await admin
      .patch(`/api/v1/admin/vouchers/${voucher.id}`)
      .send({ amountCentavos: 9000 });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('VOUCHER_LOCKED');
    const fine = await admin
      .patch(`/api/v1/admin/vouchers/${voucher.id}`)
      .send({ usageLimit: 10, description: 'Still on' });
    expect(fine.body.data).toMatchObject({ usageLimit: 10, description: 'Still on' });

    const { orderNumber } = placed.body.data.order;
    await customer.post(`/api/v1/orders/${orderNumber}/cancel`).send({});
    expect((await Voucher.findById(voucher.id).lean()).usageCount).toBe(0);
    expect((await VoucherUsage.findOne().lean()).count).toBe(0);

    // A second cancel attempt changes nothing.
    await customer.post(`/api/v1/orders/${orderNumber}/cancel`).send({});
    expect((await Voucher.findById(voucher.id).lean()).usageCount).toBe(0);
  });

  it('keeps the use when a delivered order is returned', async () => {
    const { app, admin, variant } = await storeSetup();
    await createVoucher(admin, { code: 'KEEPUSE' });
    const customer = await shopper(app, { variantId: variant.id });
    const { orderNumber } = (await placeOrder(customer, { voucherCode: 'KEEPUSE' })).body.data
      .order;
    await advance(admin, orderNumber, [
      'processing',
      'packed',
      'shipped',
      'delivery_failed',
      'returned',
    ]);
    expect((await Voucher.findOne({ code: 'KEEPUSE' }).lean()).usageCount).toBe(1);
  });
});
