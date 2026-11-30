import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp } from './helpers.js';
import { adminAgent, createCategory, createProduct, customerAgent } from './catalogFixtures.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';

useTestDatabase();

async function setup({ stock = 5, lowStockThreshold } = {}) {
  const app = buildTestApp();
  const admin = await adminAgent(app);
  const category = await createCategory(admin, { name: 'Kitchen' });
  const product = await createProduct(admin, {
    name: 'Coffee Mug',
    categoryIds: [category.id],
    variants: [{ sku: 'MUG-1', priceCentavos: 25000, initialStock: stock, lowStockThreshold }],
  });
  return { app, admin, category, product, variantId: product.variants[0].id };
}

const adjust = (agent, body) => agent.post('/api/v1/admin/inventory/adjustments').send(body);

describe('inventory adjustments', () => {
  it('is admin-only', async () => {
    const { app, variantId } = await setup();
    const customer = await customerAgent(app);
    const body = { variantId, type: 'restock', quantityDelta: 1, reason: 'Delivery' };
    expect((await request(app).post('/api/v1/admin/inventory/adjustments').send(body)).status).toBe(
      401,
    );
    expect((await adjust(customer, body)).status).toBe(403);
    expect((await customer.get('/api/v1/admin/inventory/low-stock')).status).toBe(403);
  });

  it('restocks and corrects stock with a movement and an audit entry', async () => {
    const { admin, variantId } = await setup();
    const restock = await adjust(admin, {
      variantId,
      type: 'restock',
      quantityDelta: 10,
      reason: 'Supplier delivery',
    });
    expect(restock.status).toBe(201);
    expect(restock.body.data.variant).toMatchObject({ sku: 'MUG-1', stockOnHand: 15 });
    expect(restock.body.data.movement).toMatchObject({
      type: 'restock',
      quantityDelta: 10,
      stockAfter: 15,
      reason: 'Supplier delivery',
      productName: 'Coffee Mug',
    });
    expect(restock.body.data.movement.actorEmail).toMatch(/@example\.com$/);

    const damaged = await adjust(admin, {
      variantId,
      type: 'adjustment',
      quantityDelta: -3,
      reason: 'Broken in storage',
    });
    expect(damaged.body.data.variant.stockOnHand).toBe(12);
    expect(await AuditLog.countDocuments({ action: 'inventory.adjusted' })).toBe(2);
  });

  it('never goes below zero and validates the request', async () => {
    const { admin, variantId } = await setup({ stock: 2 });
    const tooMuch = await adjust(admin, {
      variantId,
      type: 'adjustment',
      quantityDelta: -3,
      reason: 'Count',
    });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: { stockOnHand: 2 },
    });

    for (const body of [
      { variantId, type: 'restock', quantityDelta: -1, reason: 'Wrong sign' },
      { variantId, type: 'adjustment', quantityDelta: 0, reason: 'Zero' },
      { variantId, type: 'adjustment', quantityDelta: 1 },
      { variantId, type: 'order_placed', quantityDelta: -1, reason: 'Not allowed here' },
      { variantId, type: 'adjustment', quantityDelta: 1.5, reason: 'Fractions' },
    ]) {
      expect((await adjust(admin, body)).status, JSON.stringify(body)).toBe(400);
    }
    const missing = await adjust(admin, {
      variantId: '0123456789abcdef01234567',
      type: 'restock',
      quantityDelta: 1,
      reason: 'Nope',
    });
    expect(missing.status).toBe(404);
    expect((await ProductVariant.findById(variantId)).stockOnHand).toBe(2);
    // Only the opening stock movement exists.
    expect(await InventoryMovement.countDocuments({ variantId })).toBe(1);
  });

  it('stays consistent under concurrent decrements: no overselling, exact ledger', async () => {
    const { admin, variantId } = await setup({ stock: 5 });
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        adjust(admin, { variantId, type: 'adjustment', quantityDelta: -1, reason: `Count ${i}` }),
      ),
    );
    const ok = results.filter((r) => r.status === 201);
    expect(ok).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);

    expect((await ProductVariant.findById(variantId)).stockOnHand).toBe(0);
    const movements = await InventoryMovement.find({ variantId, type: 'adjustment' }).lean();
    expect(movements).toHaveLength(5);
    // Every movement records a distinct, exact stock level.
    expect(movements.map((m) => m.stockAfter).sort()).toEqual([0, 1, 2, 3, 4]);
    expect(await AuditLog.countDocuments({ action: 'inventory.adjusted' })).toBe(5);
  });

  it('keeps the ledger consistent with stock under mixed concurrent changes', async () => {
    const { admin, variantId } = await setup({ stock: 3 });
    const deltas = [5, -2, -4, 7, -1, -6, 2, -3];
    await Promise.all(
      deltas.map((quantityDelta, i) =>
        adjust(admin, {
          variantId,
          type: quantityDelta > 0 ? 'restock' : 'adjustment',
          quantityDelta,
          reason: `Change ${i}`,
        }),
      ),
    );
    const movements = await InventoryMovement.find({ variantId }).lean();
    const ledger = movements.reduce((sum, m) => sum + m.quantityDelta, 0);
    const { stockOnHand } = await ProductVariant.findById(variantId);
    expect(stockOnHand).toBe(ledger);
    expect(stockOnHand).toBeGreaterThanOrEqual(0);
  });
});

describe('movement history and low stock', () => {
  it('lists movements newest first with filters and pagination', async () => {
    const { admin, variantId } = await setup();
    await adjust(admin, { variantId, type: 'restock', quantityDelta: 4, reason: 'Delivery' });
    await adjust(admin, { variantId, type: 'adjustment', quantityDelta: -1, reason: 'Damaged' });

    const all = await admin.get(`/api/v1/admin/inventory/movements?variantId=${variantId}`);
    expect(all.body.data.map((m) => m.type)).toEqual(['adjustment', 'restock', 'initial']);
    expect(all.body.data[2].actorEmail).toMatch(/@example\.com$/);

    const restocks = await admin.get('/api/v1/admin/inventory/movements?type=restock&limit=1');
    expect(restocks.body.data).toHaveLength(1);
    expect(restocks.body.meta).toMatchObject({ total: 1, limit: 1 });
    expect((await admin.get('/api/v1/admin/inventory/movements?type=bogus')).status).toBe(400);
  });

  it('lists active variants at or below their alert level, excluding archived products', async () => {
    const { admin, category, product } = await setup({ stock: 5, lowStockThreshold: 5 });
    await createProduct(admin, {
      name: 'Teapot',
      categoryIds: [category.id],
      variants: [{ sku: 'POT-1', priceCentavos: 90000, initialStock: 20 }],
    });
    const empty = await createProduct(admin, {
      name: 'Kettle',
      categoryIds: [category.id],
      variants: [{ sku: 'KET-1', priceCentavos: 90000, initialStock: 0 }],
    });

    const res = await admin.get('/api/v1/admin/inventory/low-stock');
    expect(res.body.data.map((v) => [v.sku, v.stockOnHand])).toEqual([
      ['KET-1', 0],
      ['MUG-1', 5],
    ]);
    expect(res.body.data[1]).toMatchObject({ productName: 'Coffee Mug', lowStockThreshold: 5 });

    await admin.post(`/api/v1/admin/products/${empty.id}/status`).send({ status: 'archived' });
    const after = await admin.get('/api/v1/admin/inventory/low-stock');
    expect(after.body.data.map((v) => v.sku)).toEqual(['MUG-1']);
    expect(product.id).toBeTruthy();
  });
});
