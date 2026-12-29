import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp, capturingEmailService } from './helpers.js';
import { adminAgent, createCategory, createProduct, customerAgent } from './catalogFixtures.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';
import { Order } from '../src/modules/orders/order.model.js';
import { Payment } from '../src/modules/payments/payment.model.js';
import { PaymentEvent } from '../src/modules/payments/paymentEvent.model.js';

useTestDatabase();

const addressBody = {
  recipientName: 'Juan Dela Cruz',
  phone: '09171234567',
  line1: '123 Rizal St.',
  barangay: 'Poblacion',
  city: 'Makati',
  province: 'Metro Manila',
  region: 'NCR',
  postalCode: '1210',
};

async function setup({ stock = 5 } = {}) {
  const email = capturingEmailService();
  const app = buildTestApp(
    { PAYMENT_PROVIDER: 'sandbox' },
    { emailService: email, rateLimits: { register: { windowMs: 60_000, limit: 1000 } } },
  );
  const { paymentsService, paymentProvider } = app.locals.services;
  const admin = await adminAgent(app);
  const current = (await admin.get('/api/v1/admin/store-settings')).body.data.version;
  const settings = await admin
    .patch('/api/v1/admin/store-settings')
    .send({ version: current, shippingFeeCentavos: 15000, onlinePaymentEnabled: true });
  if (settings.status !== 200) throw new Error(JSON.stringify(settings.body));
  const store = await admin.get('/api/v1/store');
  expect(store.body.data.onlinePaymentEnabled).toBe(true);
  const tag = randomUUID().slice(0, 6).toUpperCase();
  const category = await createCategory(admin, { name: `Kitchen ${tag}` });
  const mug = await createProduct(admin, {
    name: `Mug ${tag}`,
    categoryIds: [category.id],
    variants: [{ sku: `MUG-${tag}`, priceCentavos: 25000, initialStock: stock }],
  });
  const variant = mug.variants[0];
  const customer = await shopper(app, variant.id);
  return { app, admin, email, variant, customer, paymentsService, provider: paymentProvider };
}

async function shopper(app, variantId, quantity = 2) {
  const agent = await customerAgent(app);
  agent.addressId = (await agent.post('/api/v1/me/addresses').send(addressBody)).body.data.id;
  await agent.post('/api/v1/cart/items').send({ variantId, quantity });
  return agent;
}

async function placeOnline(agent, { key = randomUUID(), channel = 'gcash' } = {}) {
  const quote = (
    await agent.post('/api/v1/checkout/preview').send({
      addressId: agent.addressId,
      paymentMethod: 'online',
      paymentChannel: channel,
    })
  ).body.data;
  return agent.post('/api/v1/orders').set('Idempotency-Key', key).send({
    addressId: agent.addressId,
    paymentMethod: 'online',
    paymentChannel: channel,
    expectedTotalCentavos: quote.totalCentavos,
  });
}

/** Delivers a signed sandbox webhook through the real HTTP endpoint. */
async function deliver(app, provider, providerPaymentId, outcome = 'paid', overrides = {}) {
  const { rawBody, headers } = provider.simulateEvent({ providerPaymentId, outcome, ...overrides });
  const res = await request(app)
    .post('/api/v1/payments/webhooks/sandbox')
    .set('Content-Type', 'application/json')
    .set(headers)
    .send(rawBody.toString('utf8'));
  return { res, rawBody, headers };
}

const sessionOf = (placed) =>
  new URL(placed.body.data.payment.checkoutUrl).searchParams.get('session');
const stockOf = async (variant) => (await ProductVariant.findById(variant.id).lean()).stockOnHand;

describe('online payment availability', () => {
  it('cannot be switched on without a configured gateway', async () => {
    const app = buildTestApp();
    const admin = await adminAgent(app);
    const res = await admin
      .patch('/api/v1/admin/store-settings')
      .send({ version: 0, onlinePaymentEnabled: true });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_PROVIDER_NOT_CONFIGURED');
    expect((await admin.get('/api/v1/admin/store-settings')).body.data).toMatchObject({
      onlinePaymentConfigured: false,
      onlinePaymentEnabled: false,
    });
  });

  it('is offered at checkout once enabled and needs a wallet choice', async () => {
    const { customer } = await setup();
    const preview = await customer
      .post('/api/v1/checkout/preview')
      .send({ addressId: customer.addressId, paymentMethod: 'online' });
    expect(preview.body.data.availablePaymentMethods[1]).toMatchObject({
      method: 'online',
      available: true,
      channels: ['gcash', 'maya'],
    });
    expect(preview.body.data.problems.map((p) => p.code)).toEqual(['PAYMENT_CHANNEL_REQUIRED']);
  });
});

describe('paying online', () => {
  it('holds the order until a verified webhook confirms payment, exactly once', async () => {
    const { app, customer, email, provider, variant } = await setup();
    const placed = await placeOnline(customer, { channel: 'maya' });
    expect(placed.status).toBe(201);
    const { order, payment } = placed.body.data;
    expect(order).toMatchObject({
      status: 'pending_payment',
      paymentStatus: 'pending',
      paymentMethod: 'online',
      paymentChannel: 'maya',
      totalCentavos: 65000,
    });
    const holdMs = new Date(order.paymentDueAt) - new Date(order.placedAt);
    expect(holdMs).toBe(30 * 60_000);
    expect(payment).toMatchObject({ status: 'pending', channel: 'maya', amountCentavos: 65000 });
    expect(payment.checkoutUrl).toMatch(/\/checkout\/sandbox\?session=sbx_/);
    // Stock is taken at placement; no confirmation email until payment is verified.
    expect(await stockOf(variant)).toBe(3);
    expect(email.sent).toHaveLength(0);

    const first = await deliver(app, provider, sessionOf(placed));
    expect(first.res.status).toBe(200);
    const paid = (await customer.get(`/api/v1/orders/${order.orderNumber}`)).body.data;
    expect(paid).toMatchObject({ status: 'placed', paymentStatus: 'paid', paymentDueAt: null });
    expect(paid.timeline.map((t) => [t.status, t.paymentStatus, t.by])).toEqual([
      ['pending_payment', 'pending', 'customer'],
      ['placed', 'paid', 'system'],
    ]);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0].text).toContain('paid online (Maya)');

    // The gateway retries the same event: acknowledged, applied once.
    const again = await request(app)
      .post('/api/v1/payments/webhooks/sandbox')
      .set('Content-Type', 'application/json')
      .set(first.headers)
      .send(first.rawBody.toString('utf8'));
    expect(again.status).toBe(200);
    expect(email.sent).toHaveLength(1);
    const events = await PaymentEvent.find().lean();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ processingStatus: 'processed', attempts: 2 });
    expect(events[0]).not.toHaveProperty('payload');
  });

  it('rejects bad signatures and unknown providers without storing anything', async () => {
    const { app, customer, provider } = await setup();
    const placed = await placeOnline(customer);
    const { rawBody } = provider.simulateEvent({
      providerPaymentId: sessionOf(placed),
      outcome: 'paid',
    });
    const forged = await request(app)
      .post('/api/v1/payments/webhooks/sandbox')
      .set('Content-Type', 'application/json')
      .set('x-sandbox-signature', 'a'.repeat(64))
      .send(rawBody.toString('utf8'));
    expect(forged.status).toBe(401);
    expect((await request(app).post('/api/v1/payments/webhooks/paymongo').send('{}')).status).toBe(
      404,
    );
    expect(await PaymentEvent.countDocuments()).toBe(0);
    const order = await Order.findOne().lean();
    expect(order.status).toBe('pending_payment');
  });

  it('does not apply a payment whose amount does not match', async () => {
    const { app, customer, provider } = await setup();
    const placed = await placeOnline(customer);
    const { res } = await deliver(app, provider, sessionOf(placed), 'paid', {
      amountCentavos: 100,
    });
    expect(res.status).toBe(200);
    expect((await Order.findOne().lean()).status).toBe('pending_payment');
    expect((await PaymentEvent.findOne().lean()).processingStatus).toBe('failed');
  });

  it('lets the customer retry after a failed payment', async () => {
    const { app, customer, provider } = await setup();
    const placed = await placeOnline(customer);
    const { orderNumber } = placed.body.data.order;
    await deliver(app, provider, sessionOf(placed), 'failed');
    expect((await Order.findOne().lean()).paymentStatus).toBe('failed');

    const retry = await customer.post(`/api/v1/orders/${orderNumber}/payment-attempts`);
    expect(retry.status).toBe(201);
    const session = new URL(retry.body.data.payment.checkoutUrl).searchParams.get('session');
    expect(session).not.toBe(sessionOf(placed));
    expect((await Order.findOne().lean()).paymentStatus).toBe('pending');
    // While that checkout is open, asking again returns the same link.
    const same = await customer.post(`/api/v1/orders/${orderNumber}/payment-attempts`);
    expect(same.body.data.payment.checkoutUrl).toBe(retry.body.data.payment.checkoutUrl);

    await deliver(app, provider, session, 'paid');
    expect(await Order.findOne().lean()).toMatchObject({ status: 'placed', paymentStatus: 'paid' });
  });

  it('keeps the order when the gateway is down and lets the customer retry', async () => {
    const { customer, provider, variant } = await setup();
    const createCheckout = provider.createCheckout;
    provider.createCheckout = async () => {
      throw new Error('gateway down');
    };
    const placed = await placeOnline(customer);
    expect(placed.status).toBe(201);
    expect(placed.body.data.order).toMatchObject({
      status: 'pending_payment',
      paymentStatus: 'failed',
    });
    expect(placed.body.data.payment).toMatchObject({ status: 'failed', checkoutUrl: null });
    expect(await stockOf(variant)).toBe(3);
    const { orderNumber } = placed.body.data.order;
    const down = await customer.post(`/api/v1/orders/${orderNumber}/payment-attempts`);
    expect(down.status).toBe(502);
    expect(down.body.error.code).toBe('PAYMENT_PROVIDER_UNAVAILABLE');

    provider.createCheckout = createCheckout;
    const up = await customer.post(`/api/v1/orders/${orderNumber}/payment-attempts`);
    expect(up.status).toBe(201);
    expect(up.body.data.payment.checkoutUrl).toMatch(/session=sbx_/);
    expect((await Order.findOne().lean()).paymentStatus).toBe('pending');
  });

  it('returns the same order and checkout for a replayed request', async () => {
    const { customer } = await setup();
    const key = randomUUID();
    const first = await placeOnline(customer, { key });
    await customer.post('/api/v1/cart/items').send({
      variantId: first.body.data.order.items[0].variantId,
      quantity: 2,
    });
    const replay = await customer.post('/api/v1/orders').set('Idempotency-Key', key).send({
      addressId: customer.addressId,
      paymentMethod: 'online',
      paymentChannel: 'gcash',
      expectedTotalCentavos: first.body.data.order.totalCentavos,
    });
    expect(replay.status).toBe(200);
    expect(replay.body.data.payment.checkoutUrl).toBe(first.body.data.payment.checkoutUrl);
    expect(await Order.countDocuments()).toBe(1);
  });

  it('only lets the owner use the sandbox checkout page', async () => {
    const { app, customer, variant } = await setup();
    const placed = await placeOnline(customer);
    const session = sessionOf(placed);
    const other = await shopper(app, variant.id, 1);
    expect((await other.get(`/api/v1/payments/sandbox/${session}`)).status).toBe(404);

    const page = await customer.get(`/api/v1/payments/sandbox/${session}`);
    expect(page.body.data).toMatchObject({ amountCentavos: 65000, channel: 'gcash' });
    const paid = await customer
      .post(`/api/v1/payments/sandbox/${session}/complete`)
      .send({ outcome: 'paid' });
    expect(paid.status).toBe(200);
    expect((await Order.findOne().lean()).paymentStatus).toBe('paid');
  });
});

/** Holds the gateway call open until release() so requests can overlap it. */
function gateCheckout(provider) {
  const original = provider.createCheckout;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let entered;
  const enteredOnce = new Promise((resolve) => (entered = resolve));
  const state = { calls: 0 };
  provider.createCheckout = async (args) => {
    state.calls += 1;
    entered();
    await gate;
    return original.call(provider, args);
  };
  return {
    state,
    release,
    entered: enteredOnce,
    restore: () => (provider.createCheckout = original),
  };
}

/**
 * Lets the next read of payment attempts finish, then holds its caller until
 * release(): that request has decided on attempts that may since have changed.
 */
function holdNextAttemptRead() {
  const { exec } = mongoose.Query.prototype;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let done;
  const read = new Promise((resolve) => (done = resolve));
  let held = false;
  const spy = vi.spyOn(mongoose.Query.prototype, 'exec').mockImplementation(async function (
    ...args
  ) {
    const hold = !held && this.model === Payment;
    if (hold) held = true;
    const result = await exec.apply(this, args);
    if (hold) {
      done();
      await gate;
    }
    return result;
  });
  return { read, release, restore: () => spy.mockRestore() };
}

async function failedOrder({ app, customer, provider }) {
  const placed = await placeOnline(customer);
  await deliver(app, provider, sessionOf(placed), 'failed');
  return placed.body.data.order.orderNumber;
}

describe('idempotent payment attempts', () => {
  it('answers in-progress while another request is opening the checkout', async () => {
    const ctx = await setup();
    const orderNumber = await failedOrder(ctx);
    const gate = gateCheckout(ctx.provider);
    const url = `/api/v1/orders/${orderNumber}/payment-attempts`;

    const first = ctx.customer.post(url).then((res) => res);
    await gate.entered;
    const second = await ctx.customer.post(url);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PAYMENT_ATTEMPT_IN_PROGRESS');

    gate.release();
    const opened = await first;
    expect(opened.status).toBe(201);
    gate.restore();

    // Asking again now reuses the checkout the first request opened.
    const third = await ctx.customer.post(url);
    expect(third.status).toBe(201);
    expect(third.body.data.payment.checkoutUrl).toBe(opened.body.data.payment.checkoutUrl);
    expect(gate.state.calls).toBe(1);
    expect(await Payment.countDocuments()).toBe(2);
  });

  it('opens one checkout for simultaneous retries', async () => {
    const ctx = await setup();
    const orderNumber = await failedOrder(ctx);
    const gate = gateCheckout(ctx.provider);
    const url = `/api/v1/orders/${orderNumber}/payment-attempts`;

    const pending = Array.from({ length: 5 }, () => ctx.customer.post(url).then((res) => res));
    await gate.entered;
    setTimeout(gate.release, 50);
    const results = await Promise.all(pending);
    gate.restore();

    expect(gate.state.calls).toBe(1);
    const opened = results.filter((r) => r.status === 201);
    expect(opened.length).toBeGreaterThanOrEqual(1);
    expect(new Set(opened.map((r) => r.body.data.payment.checkoutUrl)).size).toBe(1);
    for (const res of results.filter((r) => r.status !== 201)) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PAYMENT_ATTEMPT_IN_PROGRESS');
    }
    const attempts = await Payment.find().sort({ attemptNumber: 1 }).lean();
    expect(attempts.map((a) => [a.attemptNumber, a.status])).toEqual([
      [1, 'failed'],
      [2, 'pending'],
    ]);
  });

  it('does not open a second checkout when another retry finishes after the attempts were read', async () => {
    const ctx = await setup();
    const orderNumber = await failedOrder(ctx);
    const createCheckout = vi.spyOn(ctx.provider, 'createCheckout');
    const url = `/api/v1/orders/${orderNumber}/payment-attempts`;

    const hold = holdNextAttemptRead();
    try {
      const slow = ctx.customer.post(url).then((res) => res);
      await hold.read;
      const fast = await ctx.customer.post(url);
      expect(fast.status).toBe(201);
      hold.release();
      const late = await slow;

      expect(createCheckout).toHaveBeenCalledTimes(1);
      expect(late.status).toBe(201);
      expect(late.body.data.payment.checkoutUrl).toBe(fast.body.data.payment.checkoutUrl);
      expect(await Payment.countDocuments()).toBe(2);
    } finally {
      hold.release();
      hold.restore();
    }
  });

  it('does not open a second checkout when a retry arrives before placement opens the first', async () => {
    const ctx = await setup();
    const createCheckout = vi.spyOn(ctx.provider, 'createCheckout');
    const { startAttempt } = ctx.paymentsService;
    let retry;
    // The order is committed and visible to the customer before its first attempt exists.
    vi.spyOn(ctx.paymentsService, 'startAttempt').mockImplementation(async (order) => {
      retry = await ctx.customer.post(`/api/v1/orders/${order.orderNumber}/payment-attempts`);
      return startAttempt(order);
    });

    const placed = await placeOnline(ctx.customer);
    expect(placed.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(createCheckout).toHaveBeenCalledTimes(1);
    expect(placed.body.data.payment.checkoutUrl).toBe(retry.body.data.payment.checkoutUrl);
    expect(await Payment.countDocuments()).toBe(1);
  });

  it('numbers attempts after ones made before numbering, and moves past an abandoned one', async () => {
    const ctx = await setup();
    const orderNumber = await failedOrder(ctx);
    const order = await Order.findOne({ orderNumber }).lean();
    // An attempt created before attemptNumber existed…
    await Payment.collection.updateMany({}, { $unset: { attemptNumber: '' } });
    // …and one the server abandoned mid gateway call two minutes ago.
    const old = new Date(Date.now() - 2 * 60_000);
    await Payment.collection.insertOne({
      orderId: order._id,
      attemptNumber: 2,
      provider: 'sandbox',
      channel: 'gcash',
      amountCentavos: order.totalCentavos,
      currency: 'PHP',
      status: 'created',
      createdAt: old,
      updatedAt: old,
    });

    const retry = await ctx.customer.post(`/api/v1/orders/${orderNumber}/payment-attempts`);
    expect(retry.status).toBe(201);
    const latest = await Payment.findOne({ status: 'pending' }).lean();
    expect(latest.attemptNumber).toBe(3);
  });
});

describe('unpaid orders', () => {
  const expire = async (paymentsService) => {
    await Order.updateMany(
      { status: 'pending_payment' },
      { $set: { paymentDueAt: new Date(Date.now() - 1000) } },
    );
    return paymentsService.expireDueOrders();
  };

  it('are cancelled after the hold, restocked once, and a late payment becomes a refund', async () => {
    const { app, customer, provider, paymentsService, variant } = await setup();
    const placed = await placeOnline(customer);
    const { orderNumber } = placed.body.data.order;
    expect(await stockOf(variant)).toBe(3);

    expect(await expire(paymentsService)).toEqual({ checked: 1, expired: 1 });
    expect(await paymentsService.expireDueOrders()).toEqual({ checked: 0, expired: 0 });
    expect(await stockOf(variant)).toBe(5);
    expect(await InventoryMovement.countDocuments({ type: 'order_cancelled' })).toBe(1);
    const order = (await customer.get(`/api/v1/orders/${orderNumber}`)).body.data;
    expect(order).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'expired',
      cancellation: expect.objectContaining({ by: 'system' }),
    });
    expect((await Payment.findOne().lean()).status).toBe('expired');

    const retry = await customer.post(`/api/v1/orders/${orderNumber}/payment-attempts`);
    expect(retry.status).toBe(409);

    // The customer paid at the gateway anyway: recorded for a manual refund, stock untouched.
    await deliver(app, provider, sessionOf(placed), 'paid');
    expect(await Order.findOne().lean()).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refund_pending',
    });
    expect((await Payment.findOne().lean()).status).toBe('paid');
    expect(await stockOf(variant)).toBe(5);
  });

  it('checks the gateway before cancelling and keeps orders that were paid', async () => {
    const { customer, provider, paymentsService } = await setup();
    const placed = await placeOnline(customer);
    provider.markPaidSilently(sessionOf(placed));
    expect(await expire(paymentsService)).toEqual({ checked: 1, expired: 0 });
    expect(await Order.findOne().lean()).toMatchObject({ status: 'placed', paymentStatus: 'paid' });
  });

  it('can be cancelled by the customer, closing the checkout', async () => {
    const { customer, variant } = await setup();
    const placed = await placeOnline(customer);
    const { orderNumber } = placed.body.data.order;
    const res = await customer.post(`/api/v1/orders/${orderNumber}/cancel`).send({});
    expect(res.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'expired' });
    expect((await Payment.findOne().lean()).status).toBe('cancelled');
    expect(await stockOf(variant)).toBe(5);
  });

  it('stay consistent when payment and expiry race', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { app, customer, provider, paymentsService, variant } = await setup();
      const placed = await placeOnline(customer);
      await Order.updateOne({}, { $set: { paymentDueAt: new Date(Date.now() - 1000) } });
      await Promise.all([
        deliver(app, provider, sessionOf(placed), 'paid'),
        paymentsService.expireDueOrders(),
      ]);
      const order = await Order.findOne().lean();
      const stock = await stockOf(variant);
      // Either paid in time (stock stays taken) or cancelled with a refund (stock returned).
      if (order.status === 'placed') {
        expect(order.paymentStatus).toBe('paid');
        expect(stock).toBe(3);
      } else {
        expect(order).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending' });
        expect(stock).toBe(5);
      }
      await Promise.all([
        Order.deleteMany({}),
        Payment.deleteMany({}),
        PaymentEvent.deleteMany({}),
      ]);
    }
  });
});
