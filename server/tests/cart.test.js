import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp } from './helpers.js';
import { adminAgent, createCategory, createProduct, customerAgent } from './catalogFixtures.js';
import { Cart } from '../src/modules/cart/cart.model.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';

useTestDatabase();

async function setup() {
  const app = buildTestApp();
  const admin = await adminAgent(app);
  const category = await createCategory(admin, { name: 'Clothing' });
  const shirt = await createProduct(admin, {
    name: 'Linen Shirt',
    categoryIds: [category.id],
    options: [{ name: 'Size', values: ['S', 'M'] }],
    variants: [
      {
        optionValues: [{ name: 'Size', value: 'S' }],
        sku: 'LIN-S',
        priceCentavos: 89950,
        initialStock: 3,
      },
      {
        optionValues: [{ name: 'Size', value: 'M' }],
        sku: 'LIN-M',
        priceCentavos: 95000,
        initialStock: 0,
      },
    ],
  });
  const mug = await createProduct(admin, {
    name: 'Mug',
    categoryIds: [category.id],
    variants: [{ sku: 'MUG-1', priceCentavos: 25000, initialStock: 200 }],
  });
  const customer = await customerAgent(app);
  const [small, medium] = shirt.variants;
  return { app, admin, customer, shirt, mug, small, medium, mugVariant: mug.variants[0] };
}

const add = (agent, variantId, quantity) =>
  agent.post('/api/v1/cart/items').send({ variantId, quantity });

describe('cart access', () => {
  it('requires a signed-in customer and is scoped to that customer', async () => {
    const { app, admin, customer, small } = await setup();
    expect((await request(app).get('/api/v1/cart')).status).toBe(401);
    expect((await admin.get('/api/v1/cart')).status).toBe(403);
    expect((await request(app).get('/api/v1/wishlist')).status).toBe(401);

    await add(customer, small.id, 1);
    const other = await customerAgent(app);
    expect((await other.get('/api/v1/cart')).body.data.items).toEqual([]);
  });
});

describe('cart lines', () => {
  it('starts empty, adds lines and prices them on the server', async () => {
    const { customer, small, mugVariant } = await setup();
    expect((await customer.get('/api/v1/cart')).body.data).toEqual({
      items: [],
      itemCount: 0,
      subtotalCentavos: 0,
      currency: 'PHP',
      warnings: [],
    });

    await add(customer, small.id, 2);
    // Client-sent prices are ignored (stripped by validation).
    const res = await customer
      .post('/api/v1/cart/items')
      .send({ variantId: mugVariant.id, quantity: 3, priceCentavos: 1 });
    expect(res.status).toBe(200);
    const cart = res.body.data;
    expect(
      cart.items.map((i) => [i.sku, i.quantity, i.unitPriceCentavos, i.lineTotalCentavos]),
    ).toEqual([
      ['LIN-S', 2, 89950, 179900],
      ['MUG-1', 3, 25000, 75000],
    ]);
    expect(cart).toMatchObject({ itemCount: 5, subtotalCentavos: 254900, warnings: [] });
    expect(cart.items[0]).toMatchObject({
      productName: 'Linen Shirt',
      productSlug: 'linen-shirt',
      optionValues: [{ name: 'Size', value: 'S' }],
      maxQuantity: 3,
      lowStock: true,
      status: 'ok',
    });
    expect(JSON.stringify(cart)).not.toContain('stockOnHand');
  });

  it('adds to an existing line, capped at stock and 99', async () => {
    const { customer, small, mugVariant } = await setup();
    await add(customer, small.id, 2);
    const capped = await add(customer, small.id, 2);
    expect(capped.body.data.items[0].quantity).toBe(3);
    expect(capped.body.data.warnings).toEqual([
      expect.objectContaining({ code: 'QUANTITY_LIMITED' }),
    ]);

    await add(customer, mugVariant.id, 99);
    const max = await add(customer, mugVariant.id, 5);
    expect(max.body.data.items[1].quantity).toBe(99);
    expect((await add(customer, mugVariant.id, 100)).status).toBe(400);
  });

  it('refuses out-of-stock and unavailable items', async () => {
    const { admin, customer, medium, shirt, small } = await setup();
    const out = await add(customer, medium.id, 1);
    expect(out.status).toBe(409);
    expect(out.body.error.code).toBe('OUT_OF_STOCK');
    expect((await add(customer, '0123456789abcdef01234567', 1)).body.error.code).toBe(
      'PRODUCT_UNAVAILABLE',
    );

    await admin.post(`/api/v1/admin/products/${shirt.id}/status`).send({ status: 'archived' });
    expect((await add(customer, small.id, 1)).body.error.code).toBe('PRODUCT_UNAVAILABLE');
  });

  it('updates and removes lines', async () => {
    const { customer, small, mugVariant } = await setup();
    await add(customer, small.id, 1);
    await add(customer, mugVariant.id, 1);

    const updated = await customer
      .patch(`/api/v1/cart/items/${mugVariant.id}`)
      .send({ quantity: 4 });
    expect(updated.body.data.items[1].quantity).toBe(4);
    const capped = await customer.patch(`/api/v1/cart/items/${small.id}`).send({ quantity: 10 });
    expect(capped.body.data.items[0].quantity).toBe(3);
    expect(capped.body.data.warnings[0].code).toBe('QUANTITY_LIMITED');

    const zero = await customer.patch(`/api/v1/cart/items/${small.id}`).send({ quantity: 0 });
    expect(zero.body.data.items.map((i) => i.sku)).toEqual(['MUG-1']);
    const missing = await customer.patch(`/api/v1/cart/items/${small.id}`).send({ quantity: 1 });
    expect(missing.status).toBe(404);

    const removed = await customer.delete(`/api/v1/cart/items/${mugVariant.id}`);
    expect(removed.body.data.items).toEqual([]);

    await add(customer, mugVariant.id, 2);
    expect((await customer.delete('/api/v1/cart')).body.data.itemCount).toBe(0);
  });

  it('caps the cart at 50 lines', async () => {
    const { customer, mugVariant } = await setup();
    const cart = await Cart.create({
      userId: (await customer.get('/api/v1/auth/me')).body.data.user.id,
      items: Array.from({ length: 50 }, () => ({
        variantId: new ProductVariant()._id,
        productId: mugVariant.id,
        quantity: 1,
      })),
    });
    const full = await add(customer, mugVariant.id, 1);
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('CART_FULL');
    expect((await Cart.findById(cart._id)).items).toHaveLength(50);
  });

  it('does not create duplicate lines under concurrent adds', async () => {
    const { customer, mugVariant } = await setup();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => add(customer, mugVariant.id, 1)),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const cart = (await customer.get('/api/v1/cart')).body.data;
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBeGreaterThanOrEqual(1);
    expect(cart.items[0].quantity).toBeLessThanOrEqual(6);
    expect(await Cart.countDocuments()).toBe(1);
  });
});

describe('cart refresh on read', () => {
  it('reports price changes, stock drops and unavailable items once, and excludes them from the subtotal', async () => {
    const { admin, customer, small, mugVariant, mug } = await setup();
    await add(customer, small.id, 3);
    await add(customer, mugVariant.id, 2);

    // Price up, stock down to 1, then the mug is archived.
    await admin.patch(`/api/v1/admin/variants/${small.id}`).send({ priceCentavos: 99900 });
    await admin
      .post('/api/v1/admin/inventory/adjustments')
      .set('Idempotency-Key', randomUUID())
      .send({ variantId: small.id, type: 'adjustment', quantityDelta: -2, reason: 'Recount' });
    await admin.post(`/api/v1/admin/products/${mug.id}/status`).send({ status: 'archived' });

    const first = (await customer.get('/api/v1/cart')).body.data;
    expect(first.warnings.map((w) => w.code).sort()).toEqual([
      'PRICE_CHANGED',
      'QUANTITY_REDUCED',
      'UNAVAILABLE',
    ]);
    expect(first.warnings.find((w) => w.code === 'PRICE_CHANGED')).toMatchObject({
      previousPriceCentavos: 89950,
      priceCentavos: 99900,
    });
    expect(first.items[0]).toMatchObject({ quantity: 1, unitPriceCentavos: 99900, status: 'ok' });
    expect(first.items[1]).toMatchObject({
      status: 'unavailable',
      lineTotalCentavos: 0,
      productSlug: null,
    });
    expect(first.subtotalCentavos).toBe(99900);
    expect(first.itemCount).toBe(1);

    // Acknowledged: the same read again only reports what is still wrong.
    const second = (await customer.get('/api/v1/cart')).body.data;
    expect(second.warnings.map((w) => w.code)).toEqual(['UNAVAILABLE']);
  });

  it('flags lines that went out of stock', async () => {
    const { admin, customer, small } = await setup();
    await add(customer, small.id, 1);
    await admin
      .post('/api/v1/admin/inventory/adjustments')
      .set('Idempotency-Key', randomUUID())
      .send({
        variantId: small.id,
        type: 'adjustment',
        quantityDelta: -3,
        reason: 'Sold in store',
      });
    const cart = (await customer.get('/api/v1/cart')).body.data;
    expect(cart.items[0]).toMatchObject({
      status: 'out_of_stock',
      maxQuantity: 0,
      lineTotalCentavos: 0,
    });
    expect(cart.warnings[0].code).toBe('OUT_OF_STOCK');
    expect(cart.subtotalCentavos).toBe(0);
  });
});

describe('wishlist', () => {
  it('adds idempotently, lists active products newest first and removes', async () => {
    const { admin, customer, shirt, mug } = await setup();
    expect((await customer.put(`/api/v1/wishlist/${shirt.id}`)).status).toBe(204);
    expect((await customer.put(`/api/v1/wishlist/${shirt.id}`)).status).toBe(204);
    await customer.put(`/api/v1/wishlist/${mug.id}`);

    const list = (await customer.get('/api/v1/wishlist')).body.data;
    expect(list.map((p) => p.slug)).toEqual(['mug', 'linen-shirt']);
    expect(list[1]).toMatchObject({ priceMinCentavos: 89950, available: true });

    await admin.post(`/api/v1/admin/products/${mug.id}/status`).send({ status: 'archived' });
    expect((await customer.get('/api/v1/wishlist')).body.data.map((p) => p.slug)).toEqual([
      'linen-shirt',
    ]);
    expect((await customer.put(`/api/v1/wishlist/${mug.id}`)).status).toBe(404);

    expect((await customer.delete(`/api/v1/wishlist/${shirt.id}`)).status).toBe(204);
    expect((await customer.get('/api/v1/wishlist')).body.data).toEqual([]);
  });
});
