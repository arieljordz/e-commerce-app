import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { advance, payOnline, placeOrder, shopper, storeSetup } from './orderFixtures.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';
import { Order } from '../src/modules/orders/order.model.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';

useTestDatabase();

const stockOf = async (variant) => (await ProductVariant.findById(variant.id).lean()).stockOnHand;
const orderUrl = (n, path = '') => `/api/v1/admin/orders/${n}${path}`;

async function codOrder(opts) {
  const store = await storeSetup(opts);
  const customer = await shopper(store.app, { variantId: store.variant.id });
  const placed = await placeOrder(customer);
  if (placed.status !== 201) throw new Error(JSON.stringify(placed.body));
  return { ...store, customer, orderNumber: placed.body.data.order.orderNumber };
}

describe('admin order queue', () => {
  it('lists, filters and searches orders, and is admin-only', async () => {
    const { app, admin, customer, variant, orderNumber } = await codOrder();
    const other = await shopper(app, { variantId: variant.id, quantity: 1 });
    await placeOrder(other);

    const all = await admin.get('/api/v1/admin/orders');
    expect(all.body.meta.total).toBe(2);
    expect(all.body.data[0]).toMatchObject({
      status: 'placed',
      customer: { email: expect.stringContaining('@example.com') },
    });
    const byNumber = await admin
      .get('/api/v1/admin/orders')
      .query({ q: orderNumber.toLowerCase() });
    expect(byNumber.body.data.map((o) => o.orderNumber)).toEqual([orderNumber]);
    const { email } = (await customer.get('/api/v1/auth/me')).body.data.user;
    const byEmail = await admin.get('/api/v1/admin/orders').query({ q: email.slice(0, 9) });
    expect(byEmail.body.data.map((o) => o.orderNumber)).toEqual([orderNumber]);
    const shipped = await admin.get('/api/v1/admin/orders').query({ status: 'shipped' });
    expect(shipped.body.data).toEqual([]);

    expect((await customer.get('/api/v1/admin/orders')).status).toBe(403);
    expect((await customer.get(orderUrl(orderNumber))).status).toBe(403);
  });
});

describe('fulfilment', () => {
  it('takes a COD order from placed to delivered, confirming the cash collected', async () => {
    const { admin, customer, orderNumber } = await codOrder();
    await advance(admin, orderNumber, [
      'processing',
      'packed',
      { to: 'shipped', courierName: 'LBC', trackingReference: 'LBC123' },
    ]);
    const short = await admin
      .post(orderUrl(orderNumber, '/transitions'))
      .send({ to: 'delivered', collectedAmountCentavos: 50000 });
    expect(short.status).toBe(409);
    expect(short.body.error.code).toBe('COLLECTION_AMOUNT_MISMATCH');
    expect(short.body.error.message).toBe(
      'Confirm the amount collected: ₱650.00 is due on this order',
    );
    expect(short.body.error.details).toEqual({ totalCentavos: 65000 });

    const res = await advance(admin, orderNumber, [
      { to: 'delivered', collectedAmountCentavos: 65000 },
    ]);
    expect(res.body.data).toMatchObject({
      status: 'delivered',
      paymentStatus: 'collected',
      codCollection: { amountCentavos: 65000 },
      shipment: { courierName: 'LBC', trackingReference: 'LBC123' },
    });
    expect(res.body.data.audit.map((a) => a.action)).toEqual(Array(4).fill('order.status_changed'));

    const mine = (await customer.get(`/api/v1/orders/${orderNumber}`)).body.data;
    expect(mine.timeline.map((t) => [t.status, t.by])).toEqual([
      ['placed', 'customer'],
      ['processing', 'admin'],
      ['packed', 'admin'],
      ['shipped', 'admin'],
      ['delivered', 'admin'],
    ]);
    expect(mine).not.toHaveProperty('adminNote');
    expect(mine.canReview).toBe(true);
    const notes = (await customer.get('/api/v1/me/notifications')).body;
    expect(notes.meta.unreadCount).toBe(4);
    expect(notes.data[0]).toMatchObject({
      type: 'order_status',
      title: `Order delivered · ${orderNumber}`,
      link: `/account/orders/${orderNumber}`,
    });
  });

  it('refuses skipped steps and lets only one of two concurrent admins apply a step', async () => {
    const { admin, orderNumber } = await codOrder();
    const skip = await admin.post(orderUrl(orderNumber, '/transitions')).send({ to: 'shipped' });
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe('INVALID_STATE_TRANSITION');

    const both = await Promise.all([
      admin.post(orderUrl(orderNumber, '/transitions')).send({ to: 'processing' }),
      admin.post(orderUrl(orderNumber, '/transitions')).send({ to: 'processing' }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const order = await Order.findOne({ orderNumber }).lean();
    expect(order.statusHistory.filter((h) => h.status === 'processing')).toHaveLength(1);
  });

  it('restocks a returned parcel exactly once', async () => {
    const { admin, variant, orderNumber } = await codOrder({ stock: 5 });
    await advance(admin, orderNumber, ['processing', 'packed', 'shipped', 'delivery_failed']);
    expect((await Order.findOne({ orderNumber }).lean()).paymentStatus).toBe('failed_collection');
    expect(await stockOf(variant)).toBe(3);

    await advance(admin, orderNumber, ['returned']);
    expect(await stockOf(variant)).toBe(5);
    expect(await InventoryMovement.countDocuments({ type: 'return_received' })).toBe(1);
    const again = await admin.post(orderUrl(orderNumber, '/transitions')).send({ to: 'returned' });
    expect(again.status).toBe(409);
    expect(await stockOf(variant)).toBe(5);
  });
});

describe('admin cancellation and refunds', () => {
  it('cancels before shipping with a reason and restocks', async () => {
    const { admin, customer, variant, orderNumber } = await codOrder({ stock: 5 });
    await advance(admin, orderNumber, ['processing', 'packed']);
    const noReason = await admin.post(orderUrl(orderNumber, '/cancel')).send({});
    expect(noReason.status).toBe(400);

    const res = await admin
      .post(orderUrl(orderNumber, '/cancel'))
      .send({ reason: 'Out of stock at the warehouse' });
    expect(res.body.data).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'unpaid',
      cancellation: { by: 'admin', reason: 'Out of stock at the warehouse' },
    });
    expect(await stockOf(variant)).toBe(5);
    expect((await customer.get(`/api/v1/orders/${orderNumber}`)).body.data.status).toBe(
      'cancelled',
    );

    await advance(admin, orderNumber, []);
    const shippedLater = await admin
      .post(orderUrl(orderNumber, '/transitions'))
      .send({ to: 'processing' });
    expect(shippedLater.status).toBe(409);
  });

  it('turns a cancelled paid order into a refund, then records the manual refund', async () => {
    const store = await storeSetup({ online: true });
    const customer = await shopper(store.app, { variantId: store.variant.id });
    const placed = await placeOrder(customer, { paymentMethod: 'online', paymentChannel: 'gcash' });
    await payOnline(store.app, placed);
    const { orderNumber } = placed.body.data.order;

    const early = await store.admin
      .post(orderUrl(orderNumber, '/refunds'))
      .send({ amountCentavos: 65000, providerReference: 'ref_123', reason: 'Customer request' });
    expect(early.status).toBe(409);

    const cancelled = await store.admin
      .post(orderUrl(orderNumber, '/cancel'))
      .send({ reason: 'Customer asked by phone' });
    expect(cancelled.body.data.paymentStatus).toBe('refund_pending');

    const tooMuch = await store.admin
      .post(orderUrl(orderNumber, '/refunds'))
      .send({ amountCentavos: 99999, providerReference: 'ref_123', reason: 'Customer request' });
    expect(tooMuch.status).toBe(400);
    const refund = await store.admin
      .post(orderUrl(orderNumber, '/refunds'))
      .send({ amountCentavos: 65000, providerReference: 'ref_123', reason: 'Customer request' });
    expect(refund.body.data).toMatchObject({
      paymentStatus: 'refunded',
      refunds: [{ amountCentavos: 65000, providerReference: 'ref_123' }],
    });
    const notes = (await customer.get('/api/v1/me/notifications')).body.data;
    expect(notes[0].title).toBe(`Refund issued · ${orderNumber}`);
  });
});

describe('shipping fee and notes', () => {
  it('changes the fee of an unpaid COD order until it ships', async () => {
    const { admin, customer, orderNumber } = await codOrder();
    const res = await admin
      .patch(orderUrl(orderNumber, '/shipping-fee'))
      .send({ shippingFeeCentavos: 25000, reason: 'Remote island delivery' });
    expect(res.body.data).toMatchObject({
      shippingFeeCentavos: 25000,
      totalCentavos: 75000,
      shippingFeeAdjustments: [{ fromCentavos: 15000, toCentavos: 25000 }],
    });
    expect((await customer.get(`/api/v1/orders/${orderNumber}`)).body.data.totalCentavos).toBe(
      75000,
    );
    expect(await AuditLog.countDocuments({ action: 'order.shipping_fee_changed' })).toBe(1);

    await advance(admin, orderNumber, ['processing', 'packed', 'shipped']);
    const locked = await admin
      .patch(orderUrl(orderNumber, '/shipping-fee'))
      .send({ shippingFeeCentavos: 0, reason: 'Goodwill' });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('SHIPPING_FEE_LOCKED');
  });

  it('keeps the internal note away from the customer', async () => {
    const { admin, customer, orderNumber } = await codOrder();
    const res = await admin
      .patch(orderUrl(orderNumber, '/note'))
      .send({ adminNote: 'Call before delivery' });
    expect(res.body.data.adminNote).toBe('Call before delivery');
    const mine = (await customer.get(`/api/v1/orders/${orderNumber}`)).body.data;
    expect(JSON.stringify(mine)).not.toContain('Call before delivery');
  });
});
