import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp, capturingEmailService } from './helpers.js';
import { adminAgent, createCategory, createProduct, customerAgent } from './catalogFixtures.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';
import { Order } from '../src/modules/orders/order.model.js';
import { Cart } from '../src/modules/cart/cart.model.js';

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

async function setup({ shippingFeeCentavos = 15000, stock = 5, ...settings } = {}) {
  const email = capturingEmailService();
  // Many shoppers register in one test; lift the sign-up limit.
  const app = buildTestApp(undefined, {
    emailService: email,
    rateLimits: { register: { windowMs: 60_000, limit: 1000 } },
  });
  const admin = await adminAgent(app);
  await admin
    .patch('/api/v1/admin/store-settings')
    .send({ version: 0, shippingFeeCentavos, ...settings });
  const category = await createCategory(admin, { name: 'Kitchen' });
  const mug = await createProduct(admin, {
    name: 'Mug',
    categoryIds: [category.id],
    options: [{ name: 'Color', values: ['White'] }],
    variants: [
      {
        optionValues: [{ name: 'Color', value: 'White' }],
        sku: 'MUG-W',
        priceCentavos: 25000,
        initialStock: stock,
      },
    ],
  });
  const variant = mug.variants[0];
  return { app, admin, email, mug, variant, customer: await shopper(app) };
}

/** A new customer with a saved address. */
async function shopper(app) {
  const agent = await customerAgent(app);
  const res = await agent.post('/api/v1/me/addresses').send(addressBody);
  agent.addressId = res.body.data.id;
  return agent;
}

const addToCart = (agent, variantId, quantity) =>
  agent.post('/api/v1/cart/items').send({ variantId, quantity });

const preview = (agent, body = {}) =>
  agent.post('/api/v1/checkout/preview').send({ addressId: agent.addressId, ...body });

async function place(agent, { key = randomUUID(), ...overrides } = {}) {
  const quote = (await preview(agent, { paymentMethod: 'cod' })).body.data;
  return agent
    .post('/api/v1/orders')
    .set('Idempotency-Key', key)
    .send({
      addressId: agent.addressId,
      paymentMethod: 'cod',
      expectedTotalCentavos: quote.totalCentavos,
      ...overrides,
    });
}

describe('checkout preview', () => {
  it('prices the cart on the server with the flat shipping fee', async () => {
    const { customer, variant } = await setup();
    await addToCart(customer, variant.id, 2);
    const res = await preview(customer, { paymentMethod: 'cod' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      subtotalCentavos: 50000,
      discountCentavos: 0,
      shippingFeeCentavos: 15000,
      totalCentavos: 65000,
      problems: [],
    });
    expect(res.body.data.lines[0]).toMatchObject({
      sku: 'MUG-W',
      variantLabel: 'White',
      quantity: 2,
      unitPriceCentavos: 25000,
    });
    expect(res.body.data.availablePaymentMethods).toEqual([
      { method: 'cod', available: true, reason: null },
      expect.objectContaining({ method: 'online', available: false }),
    ]);
  });

  it('applies free shipping at the threshold and refuses COD above the limit', async () => {
    const { customer, variant } = await setup({
      stock: 50,
      freeShippingThresholdCentavos: 100000,
      codMaxOrderTotalCentavos: 200000,
    });
    await addToCart(customer, variant.id, 4);
    expect((await preview(customer)).body.data).toMatchObject({
      subtotalCentavos: 100000,
      shippingFeeCentavos: 0,
      totalCentavos: 100000,
    });

    await customer.patch(`/api/v1/cart/items/${variant.id}`).send({ quantity: 9 });
    const res = await preview(customer, { paymentMethod: 'cod' });
    expect(res.body.data.totalCentavos).toBe(225000);
    expect(res.body.data.availablePaymentMethods[0]).toMatchObject({
      available: false,
      code: 'COD_LIMIT_EXCEEDED',
      limitCentavos: 200000,
    });
    expect(res.body.data.problems.map((p) => p.code)).toEqual(['COD_LIMIT_EXCEEDED']);

    const order = await place(customer);
    expect(order.status).toBe(409);
    expect(order.body.error.code).toBe('COD_LIMIT_EXCEEDED');
  });

  it('reports an empty cart, short stock and someone else’s address as problems', async () => {
    const { app, admin, customer, variant } = await setup({ stock: 2 });
    expect((await preview(customer)).body.data.problems.map((p) => p.code)).toEqual(['CART_EMPTY']);

    await addToCart(customer, variant.id, 2);
    await admin
      .post('/api/v1/admin/inventory/adjustments')
      .set('Idempotency-Key', randomUUID())
      .send({ variantId: variant.id, type: 'adjustment', quantityDelta: -1, reason: 'Broken' });
    const other = await shopper(app);
    const res = await customer
      .post('/api/v1/checkout/preview')
      .send({ addressId: other.addressId });
    expect(res.body.data.problems).toEqual([
      expect.objectContaining({ code: 'OUT_OF_STOCK', variantId: variant.id, available: 1 }),
      expect.objectContaining({ code: 'ADDRESS_NOT_FOUND' }),
    ]);
    // The preview never writes: the cart still has 2.
    expect((await Cart.findOne({}).lean()).items[0].quantity).toBe(2);
  });

  it('is customer-only', async () => {
    const { app, admin } = await setup();
    expect((await request(app).post('/api/v1/checkout/preview').send({})).status).toBe(401);
    expect((await admin.post('/api/v1/checkout/preview').send({})).status).toBe(403);
    expect((await admin.get('/api/v1/orders')).status).toBe(403);
  });
});

describe('placing a COD order', () => {
  it('takes stock, records movements, snapshots the order and empties the cart', async () => {
    const { admin, customer, email, variant, mug } = await setup();
    await addToCart(customer, variant.id, 2);
    const res = await place(customer, { customerNote: 'Leave at the gate' });
    expect(res.status).toBe(201);
    const order = res.body.data.order;
    expect(order.orderNumber).toMatch(/^ORD-\d{6}-[0-9A-Z]{6}$/);
    expect(order).toMatchObject({
      status: 'placed',
      paymentStatus: 'unpaid',
      paymentMethod: 'cod',
      subtotalCentavos: 50000,
      shippingFeeCentavos: 15000,
      totalCentavos: 65000,
      customerNote: 'Leave at the gate',
      canCancel: true,
      shippingAddress: expect.objectContaining({ city: 'Makati', recipientName: 'Juan Dela Cruz' }),
    });
    expect(order.items).toEqual([
      expect.objectContaining({ sku: 'MUG-W', productName: 'Mug', quantity: 2 }),
    ]);
    expect(order.timeline).toEqual([
      expect.objectContaining({ status: 'placed', paymentStatus: 'unpaid', by: 'customer' }),
    ]);
    expect(order).not.toHaveProperty('adminNote');

    const stored = await ProductVariant.findById(variant.id).lean();
    expect(stored.stockOnHand).toBe(3);
    expect(stored.hasBeenOrdered).toBe(true);
    const movement = await InventoryMovement.findOne({ type: 'order_placed' }).lean();
    expect(movement).toMatchObject({ quantityDelta: -2, stockAfter: 3, referenceType: 'order' });
    expect((await customer.get('/api/v1/cart')).body.data.items).toEqual([]);

    expect(email.sent).toHaveLength(1);
    expect(email.sent[0].subject).toBe(`Order ${order.orderNumber} received`);
    expect(email.sent[0].text).toContain('cash on delivery');

    // Later catalogue and address changes do not touch the order.
    await admin.patch(`/api/v1/admin/variants/${variant.id}`).send({ priceCentavos: 99900 });
    await admin.patch(`/api/v1/admin/products/${mug.id}`).send({
      version: (await admin.get(`/api/v1/admin/products/${mug.id}`)).body.data.version,
      name: 'Renamed',
    });
    await customer.patch(`/api/v1/me/addresses/${customer.addressId}`).send({ city: 'Pasig' });
    const again = (await customer.get(`/api/v1/orders/${order.orderNumber}`)).body.data;
    expect(again.items[0]).toMatchObject({ productName: 'Mug', unitPriceCentavos: 25000 });
    expect(again.shippingAddress.city).toBe('Makati');
  });

  it('refuses when the total changed since the customer saw it', async () => {
    const { admin, customer, variant } = await setup();
    await addToCart(customer, variant.id, 1);
    const quote = (await preview(customer, { paymentMethod: 'cod' })).body.data;
    await admin.patch(`/api/v1/admin/variants/${variant.id}`).send({ priceCentavos: 30000 });
    const res = await customer.post('/api/v1/orders').set('Idempotency-Key', randomUUID()).send({
      addressId: customer.addressId,
      paymentMethod: 'cod',
      expectedTotalCentavos: quote.totalCentavos,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'PRICE_CHANGED',
      details: { totalCentavos: 45000 },
    });
    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(5);
    expect(await Order.countDocuments()).toBe(0);
  });

  it('rejects online payment until a gateway is configured, and bad requests', async () => {
    const { customer, variant } = await setup();
    await addToCart(customer, variant.id, 1);
    const online = await place(customer, { paymentMethod: 'online' });
    expect(online.status).toBe(409);
    expect(online.body.error.code).toBe('PAYMENT_METHOD_UNAVAILABLE');

    const noKey = await customer
      .post('/api/v1/orders')
      .send({ addressId: customer.addressId, paymentMethod: 'cod', expectedTotalCentavos: 1 });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.details[0].path).toBe('Idempotency-Key');
  });

  it('refuses an empty cart', async () => {
    const { customer } = await setup();
    const res = await place(customer);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CART_EMPTY');
  });
});

describe('idempotent placement', () => {
  it('returns the same order for a replayed key and refuses a reused key', async () => {
    const { customer, variant } = await setup();
    await addToCart(customer, variant.id, 1);
    const key = randomUUID();
    const first = await place(customer, { key });
    expect(first.status).toBe(201);
    const replay = await customer.post('/api/v1/orders').set('Idempotency-Key', key).send({
      addressId: customer.addressId,
      paymentMethod: 'cod',
      expectedTotalCentavos: first.body.data.order.totalCentavos,
    });
    expect(replay.status).toBe(200);
    expect(replay.body.data.order.orderNumber).toBe(first.body.data.order.orderNumber);
    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(4);

    const reused = await customer.post('/api/v1/orders').set('Idempotency-Key', key).send({
      addressId: customer.addressId,
      paymentMethod: 'cod',
      expectedTotalCentavos: first.body.data.order.totalCentavos,
      customerNote: 'different',
    });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('creates one order when the same request is sent twice at once', async () => {
    const { customer, variant } = await setup();
    await addToCart(customer, variant.id, 2);
    const quote = (await preview(customer, { paymentMethod: 'cod' })).body.data;
    const key = randomUUID();
    const send = () =>
      customer.post('/api/v1/orders').set('Idempotency-Key', key).send({
        addressId: customer.addressId,
        paymentMethod: 'cod',
        expectedTotalCentavos: quote.totalCentavos,
      });
    const results = await Promise.all([send(), send(), send()]);
    for (const res of results) expect([200, 201]).toContain(res.status);
    expect(new Set(results.map((r) => r.body.data.order.orderNumber)).size).toBe(1);
    expect(await Order.countDocuments()).toBe(1);
    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(3);
  });
});

describe('stock races at checkout', () => {
  it('never oversells when many customers buy the last items at once', async () => {
    const { app, variant } = await setup({ stock: 3 });
    const shoppers = [];
    for (let i = 0; i < 7; i += 1) {
      const agent = await shopper(app);
      await addToCart(agent, variant.id, 1);
      shoppers.push(agent);
    }
    const results = await Promise.all(shoppers.map((agent) => place(agent)));
    const placed = results.filter((r) => r.status === 201);
    const refused = results.filter((r) => r.status === 409);
    expect(placed).toHaveLength(3);
    expect(refused).toHaveLength(4);
    for (const res of refused) expect(res.body.error.code).toBe('OUT_OF_STOCK');

    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(0);
    const movements = await InventoryMovement.find({ type: 'order_placed' }).lean();
    expect(movements).toHaveLength(3);
    expect(movements.map((m) => m.stockAfter).sort()).toEqual([0, 1, 2]);
  });
});

describe('order history and cancellation', () => {
  it('lists and shows only the customer’s own orders', async () => {
    const { app, customer, variant } = await setup();
    await addToCart(customer, variant.id, 1);
    const { orderNumber } = (await place(customer)).body.data.order;

    const list = await customer.get('/api/v1/orders');
    expect(list.body.data).toEqual([
      expect.objectContaining({ orderNumber, itemCount: 1, totalCentavos: 40000 }),
    ]);
    expect(list.body.meta).toMatchObject({ page: 1, total: 1 });

    const other = await shopper(app);
    expect((await other.get(`/api/v1/orders/${orderNumber}`)).status).toBe(404);
    expect((await other.post(`/api/v1/orders/${orderNumber}/cancel`).send({})).status).toBe(404);
    expect((await other.get('/api/v1/orders')).body.data).toEqual([]);
    expect((await customer.get('/api/v1/orders/ORD-000000-AAAAAA')).status).toBe(404);
    expect((await customer.get('/api/v1/orders/not-an-order')).status).toBe(400);
  });

  it('cancels a placed order once and returns its stock once', async () => {
    const { customer, variant } = await setup();
    await addToCart(customer, variant.id, 2);
    const { orderNumber } = (await place(customer)).body.data.order;
    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(3);

    const results = await Promise.all([
      customer.post(`/api/v1/orders/${orderNumber}/cancel`).send({ reason: 'Changed my mind' }),
      customer.post(`/api/v1/orders/${orderNumber}/cancel`).send({}),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    const ok = results.find((r) => r.status === 200).body.data;
    expect(ok).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid', canCancel: false });
    expect(ok.timeline.map((t) => t.status)).toEqual(['placed', 'cancelled']);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('INVALID_STATE_TRANSITION');

    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(5);
    expect(await InventoryMovement.countDocuments({ type: 'order_cancelled' })).toBe(1);
  });

  it('refuses to cancel once the store is processing the order', async () => {
    const { customer, variant } = await setup();
    await addToCart(customer, variant.id, 1);
    const { orderNumber } = (await place(customer)).body.data.order;
    await Order.updateOne({ orderNumber }, { $set: { status: 'processing' } });
    const res = await customer.post(`/api/v1/orders/${orderNumber}/cancel`).send({});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATE_TRANSITION');
    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(4);
  });
});
