/**
 * End-to-end journeys through the real HTTP API (docs/TEST_STRATEGY.md "E2E journeys"):
 * every request goes through routing, validation, cookies, services and a real
 * MongoDB replica set (in memory). Each journey uses its own store fixture.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { addressBody, advance, payOnline, storeSetup } from './orderFixtures.js';
import { customerAgent } from './catalogFixtures.js';
import { ALLOWED_ORIGIN } from './helpers.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';

useTestDatabase();

const API = '/api/v1';

async function register(app, email) {
  const agent = request.agent(app);
  const res = await agent.post(`${API}/auth/register`).set('Origin', ALLOWED_ORIGIN).send({
    name: 'Juan Dela Cruz',
    email,
    password: 'a long enough password',
    privacyConsent: true,
  });
  expect(res.status).toBe(201);
  return agent;
}

async function checkout(agent, body = {}) {
  const preview = await agent
    .post(`${API}/checkout/preview`)
    .send({ addressId: agent.addressId, paymentMethod: 'cod', ...body });
  expect(preview.status).toBe(200);
  expect(preview.body.data.problems).toEqual([]);
  const placed = await agent
    .post(`${API}/orders`)
    .set('Idempotency-Key', randomUUID())
    .send({
      addressId: agent.addressId,
      paymentMethod: 'cod',
      expectedTotalCentavos: preview.body.data.totalCentavos,
      ...body,
    });
  expect(placed.status).toBe(201);
  return { preview: preview.body.data, order: placed.body.data.order, placed };
}

describe('journey: guest browsing', () => {
  it('lists and opens a product, but needs an account for the cart', async () => {
    const { app, product } = await storeSetup();
    const list = await request(app).get(`${API}/products`);
    expect(list.status).toBe(200);
    expect(list.body.data.some((p) => p.slug === product.slug)).toBe(true);

    const detail = await request(app).get(`${API}/products/${product.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.variants[0]).not.toHaveProperty('stockOnHand');

    // Public store details expose only customer-facing settings.
    const store = await request(app).get(`${API}/store`);
    expect(store.status).toBe(200);
    expect(store.body.data.shippingFeeCentavos).toBe(15000);
    expect(Object.keys(store.body.data).sort()).toEqual([
      'codEnabled',
      'codMaxOrderTotalCentavos',
      'contactEmail',
      'contactPhone',
      'currency',
      'freeShippingThresholdCentavos',
      'onlinePaymentEnabled',
      'shippingFeeCentavos',
      'storeName',
    ]);

    expect((await request(app).get(`${API}/cart`)).status).toBe(401);
    expect((await request(app).get(`${API}/admin/orders`)).status).toBe(401);
  });
});

describe('journey: COD purchase to review', () => {
  it('registers, buys with a voucher, is fulfilled with cash collected, and reviews', async () => {
    const { app, admin, email, product, variant } = await storeSetup({
      stock: 5,
      env: { EMAIL_ORDER_UPDATES: 'true' },
    });
    const voucher = await admin.post(`${API}/admin/vouchers`).send({
      code: 'WELCOME50',
      type: 'fixed',
      amountCentavos: 5000,
      perUserLimit: 1,
      isActive: true,
    });
    expect(voucher.status).toBe(201);

    // Customer signs up, saves an address and fills the cart.
    const customerEmail = `journey-${randomUUID().slice(0, 8)}@example.com`;
    const customer = await register(app, customerEmail);
    const address = await customer.post(`${API}/me/addresses`).send(addressBody);
    customer.addressId = address.body.data.id;
    const cart = await customer
      .post(`${API}/cart/items`)
      .send({ variantId: variant.id, quantity: 2 });
    expect(cart.body.data.subtotalCentavos).toBe(50000);

    // The client cannot set prices: extra fields are ignored and totals come from the server.
    const { preview, order } = await checkout(customer, { voucherCode: 'welcome50' });
    expect(preview).toMatchObject({
      subtotalCentavos: 50000,
      discountCentavos: 5000,
      shippingFeeCentavos: 15000,
      totalCentavos: 60000,
    });
    expect(order).toMatchObject({
      status: 'placed',
      paymentStatus: 'unpaid',
      totalCentavos: 60000,
    });
    expect(order.voucher).toEqual({ code: 'WELCOME50', discountCentavos: 5000 });
    expect(
      email.sent.some((m) => m.to === customerEmail && m.subject.includes(order.orderNumber)),
    ).toBe(true);
    expect((await customer.get(`${API}/cart`)).body.data.itemCount).toBe(0);
    expect((await ProductVariant.findById(variant.id)).stockOnHand).toBe(3);

    // The voucher cannot be used twice by the same customer.
    await customer.post(`${API}/cart/items`).send({ variantId: variant.id, quantity: 1 });
    const again = await customer
      .post(`${API}/checkout/preview`)
      .send({ addressId: customer.addressId, paymentMethod: 'cod', voucherCode: 'WELCOME50' });
    expect(again.body.data.problems.map((p) => p.code)).toContain('VOUCHER_LIMIT_REACHED');
    await customer.delete(`${API}/cart`);

    // Admin fulfils the order with a tracking reference and collects the cash.
    await advance(admin, order.orderNumber, [
      'processing',
      'packed',
      { to: 'shipped', courierName: 'LBC', trackingReference: 'LBC-123456' },
    ]);
    const shipped = await customer.get(`${API}/orders/${order.orderNumber}`);
    expect(shipped.body.data.shipment).toMatchObject({
      courierName: 'LBC',
      trackingReference: 'LBC-123456',
    });
    expect(shipped.body.data.canCancel).toBe(false);
    expect(shipped.body.data).not.toHaveProperty('adminNote');

    const short = await admin
      .post(`${API}/admin/orders/${order.orderNumber}/transitions`)
      .send({ to: 'delivered', collectedAmountCentavos: 59999 });
    expect(short.status).toBe(409);
    await advance(admin, order.orderNumber, [{ to: 'delivered', collectedAmountCentavos: 60000 }]);

    const delivered = (await customer.get(`${API}/orders/${order.orderNumber}`)).body.data;
    expect(delivered).toMatchObject({
      status: 'delivered',
      paymentStatus: 'collected',
      canReview: true,
    });
    expect(delivered.timeline.map((t) => t.status)).toEqual([
      'placed',
      'processing',
      'packed',
      'shipped',
      'delivered',
    ]);

    // In-app notifications and order-update emails were produced.
    const notes = (await customer.get(`${API}/me/notifications`)).body;
    expect(notes.meta.unreadCount).toBeGreaterThanOrEqual(4);
    await vi.waitFor(() =>
      expect(email.sent.map((m) => m.subject)).toContain(
        `Order shipped: order ${order.orderNumber}`,
      ),
    );

    // Review → moderation → public rating.
    const review = await customer
      .post(`${API}/products/${product.id}/reviews`)
      .send({ orderNumber: order.orderNumber, rating: 5, body: 'Great mug' });
    expect(review.status).toBe(201);
    expect((await request(app).get(`${API}/products/${product.slug}/reviews`)).body.data).toEqual(
      [],
    );
    const pending = (await admin.get(`${API}/admin/reviews?status=pending`)).body.data;
    const mine = pending.find((r) => r.orderNumber === order.orderNumber);
    await admin.post(`${API}/admin/reviews/${mine.id}/moderate`).send({ status: 'published' });
    const publicReviews = (await request(app).get(`${API}/products/${product.slug}/reviews`)).body
      .data;
    expect(publicReviews).toHaveLength(1);
    expect(publicReviews[0]).not.toHaveProperty('email');
    expect((await request(app).get(`${API}/products/${product.slug}`)).body.data).toMatchObject({
      ratingAverage: 5,
      ratingCount: 1,
    });

    // The inventory ledger explains the stock exactly.
    const movements = await InventoryMovement.find({ variantId: variant.id }).lean();
    const net = movements.reduce((sum, m) => sum + m.quantityDelta, 0);
    expect(net).toBe(3);

    // Every admin step is in the audit log.
    const audit = (await admin.get(`${API}/admin/audit-logs?entityType=order`)).body.data;
    expect(audit.filter((a) => a.action === 'order.status_changed').length).toBeGreaterThanOrEqual(
      4,
    );
  });
});

describe('journey: online payment', () => {
  it('pays with GCash through a signed webhook, once', async () => {
    const { app, email, variant } = await storeSetup({ online: true });
    const customerEmail = `online-${randomUUID().slice(0, 8)}@example.com`;
    const customer = await register(app, customerEmail);
    customer.addressId = (
      await customer.post(`${API}/me/addresses`).send(addressBody)
    ).body.data.id;
    await customer.post(`${API}/cart/items`).send({ variantId: variant.id, quantity: 1 });

    const { order, placed } = await checkout(customer, {
      paymentMethod: 'online',
      paymentChannel: 'gcash',
    });
    expect(order).toMatchObject({ status: 'pending_payment', paymentStatus: 'pending' });
    expect(placed.body.data.payment.checkoutUrl).toBeTruthy();
    // The browser coming back is not proof of payment.
    expect((await customer.get(`${API}/orders/${order.orderNumber}`)).body.data.paymentStatus).toBe(
      'pending',
    );

    const first = await payOnline(app, placed);
    expect(first.status).toBe(200);
    const duplicate = await payOnline(app, placed);
    expect(duplicate.status).toBe(200);

    const paid = (await customer.get(`${API}/orders/${order.orderNumber}`)).body.data;
    expect(paid).toMatchObject({ status: 'placed', paymentStatus: 'paid' });
    expect(paid.timeline.filter((t) => t.paymentStatus === 'paid')).toHaveLength(1);
    expect(email.sent.filter((m) => m.to === customerEmail)).toHaveLength(1);

    // A forged webhook is refused.
    const forged = await request(app)
      .post(`${API}/payments/webhooks/sandbox`)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: { id: 'evt_forged' } }));
    expect(forged.status).toBe(401);
  });
});

describe('journey: password reset', () => {
  it('resets a password from the emailed link and signs out old sessions', async () => {
    const { app, email } = await storeSetup();
    const address = `reset-${randomUUID().slice(0, 8)}@example.com`;
    const oldSession = await register(app, address);

    const forgot = await request(app).post(`${API}/auth/forgot-password`).send({ email: address });
    expect(forgot.status).toBeLessThan(300);
    await vi.waitFor(() => expect(email.sent.some((m) => m.to === address)).toBe(true));
    const link = email.sent.find((m) => m.to === address).text.match(/https?:\/\/\S+/)[0];
    // In the fragment, so it never reaches server logs or Referer headers.
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');

    const reset = await request(app)
      .post(`${API}/auth/reset-password`)
      .send({ token, password: 'another long password' });
    expect(reset.status).toBeLessThan(300);
    expect(
      (
        await request(app)
          .post(`${API}/auth/reset-password`)
          .send({ token, password: 'x'.repeat(20) })
      ).status,
    ).toBe(400);
    expect((await oldSession.get(`${API}/auth/me`)).status).toBe(401);

    const login = await request(app)
      .post(`${API}/auth/login`)
      .send({ email: address, password: 'another long password' });
    expect(login.status).toBe(200);
  });
});

describe('journey: access control', () => {
  it('keeps customers out of the admin and out of each other’s data', async () => {
    const { app, admin, variant, product } = await storeSetup();
    const alice = await customerAgent(app);
    alice.addressId = (await alice.post(`${API}/me/addresses`).send(addressBody)).body.data.id;
    await alice.post(`${API}/cart/items`).send({ variantId: variant.id, quantity: 1 });
    const { order } = await checkout(alice);
    const bob = await customerAgent(app);

    for (const path of [
      '/admin/orders',
      '/admin/customers',
      '/admin/dashboard',
      '/admin/audit-logs',
    ]) {
      expect((await bob.get(`${API}${path}`)).status).toBe(403);
    }
    expect(
      (
        await bob
          .post(`${API}/admin/orders/${order.orderNumber}/transitions`)
          .send({ to: 'processing' })
      ).status,
    ).toBe(403);

    // Someone else's order looks like it does not exist.
    expect((await bob.get(`${API}/orders/${order.orderNumber}`)).status).toBe(404);
    expect((await bob.post(`${API}/orders/${order.orderNumber}/cancel`).send({})).status).toBe(404);
    expect((await bob.get(`${API}/orders`)).body.data).toEqual([]);
    const aliceAddress = alice.addressId;
    expect(
      (await bob.patch(`${API}/me/addresses/${aliceAddress}`).send({ label: 'x' })).status,
    ).toBe(404);

    // Bob cannot review a product through Alice's order.
    await advance(admin, order.orderNumber, [
      'processing',
      'packed',
      'shipped',
      { to: 'delivered', collectedAmountCentavos: order.totalCentavos },
    ]);
    const review = await bob
      .post(`${API}/products/${product.id}/reviews`)
      .send({ orderNumber: order.orderNumber, rating: 1 });
    expect(review.status).toBe(403);

    // Alice's notifications are hers alone.
    const note = (await alice.get(`${API}/me/notifications`)).body.data[0];
    expect((await bob.post(`${API}/me/notifications/${note.id}/read`)).status).toBe(404);

    // A state-changing request from another site is refused even with a valid session.
    const crossSite = await alice
      .post(`${API}/cart/items`)
      .set('Origin', 'https://evil.example')
      .send({ variantId: variant.id });
    expect(crossSite.status).toBe(403);
  });
});
