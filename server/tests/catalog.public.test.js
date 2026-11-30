import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp } from './helpers.js';
import { adminAgent, createCategory, createProduct } from './catalogFixtures.js';

useTestDatabase();

async function seed() {
  const app = buildTestApp();
  const admin = await adminAgent(app);
  const clothing = await createCategory(admin, { name: 'Clothing', sortOrder: 1 });
  const shirts = await createCategory(admin, { name: 'Shirts', parentId: clothing.id });
  const kitchen = await createCategory(admin, { name: 'Kitchen', sortOrder: 0 });
  await createCategory(admin, { name: 'Hidden', isActive: false });

  const shirt = await createProduct(admin, {
    name: 'Linen Shirt',
    brand: 'Acme',
    tags: ['summer'],
    categoryIds: [shirts.id],
    options: [{ name: 'Size', values: ['S', 'M', 'L'] }],
    variants: [
      {
        optionValues: [{ name: 'Size', value: 'S' }],
        sku: 'LIN-S',
        priceCentavos: 89900,
        compareAtPriceCentavos: 99900,
        initialStock: 3,
      },
      {
        optionValues: [{ name: 'Size', value: 'M' }],
        sku: 'LIN-M',
        priceCentavos: 95000,
        initialStock: 0,
      },
      {
        optionValues: [{ name: 'Size', value: 'L' }],
        sku: 'LIN-L',
        priceCentavos: 99000,
        initialStock: 50,
        isActive: false,
      },
    ],
  });
  const mug = await createProduct(admin, {
    name: 'Coffee Mug',
    categoryIds: [kitchen.id],
    variants: [{ sku: 'MUG-1', priceCentavos: 25000, initialStock: 0 }],
  });
  const draft = await createProduct(admin, {
    name: 'Draft Kettle',
    categoryIds: [kitchen.id],
    variants: [{ sku: 'KET-1', priceCentavos: 150000, initialStock: 5 }],
    publish: false,
  });
  return { app, admin, shirt, mug, draft };
}

describe('GET /categories', () => {
  it('returns the active tree without authentication', async () => {
    const { app } = await seed();
    const res = await request(app).get('/api/v1/categories');
    expect(res.status).toBe(200);
    expect(res.body.data.map((c) => c.slug)).toEqual(['kitchen', 'clothing']);
    expect(res.body.data[1].children.map((c) => c.slug)).toEqual(['shirts']);
  });
});

describe('GET /products', () => {
  it('lists only active products with cards that hide stock counts', async () => {
    const { app } = await seed();
    const res = await request(app).get('/api/v1/products');
    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.slug)).toEqual(['coffee-mug', 'linen-shirt']);
    const shirt = res.body.data[1];
    expect(shirt).toMatchObject({
      name: 'Linen Shirt',
      // The inactive L variant does not count towards the price range.
      priceMinCentavos: 89900,
      priceMaxCentavos: 95000,
      compareAtPriceCentavos: 99900,
      currency: 'PHP',
      available: true,
    });
    expect(shirt.image.url).toMatch(/^https:\/\/images\.test\//);
    expect(JSON.stringify(res.body)).not.toMatch(/stockOnHand|publicId|version/);
    expect(res.body.data[0].available).toBe(false);
    expect(res.body.meta).toEqual({ page: 1, limit: 24, total: 2, totalPages: 1 });
  });

  it('filters by parent or child category, price overlap and search', async () => {
    const { app } = await seed();
    const slugs = async (query) =>
      (await request(app).get(`/api/v1/products?${query}`)).body.data.map((p) => p.slug);

    expect(await slugs('category=clothing')).toEqual(['linen-shirt']);
    expect(await slugs('category=shirts')).toEqual(['linen-shirt']);
    expect(await slugs('category=hidden')).toEqual([]);
    expect(await slugs('category=nope')).toEqual([]);
    expect(await slugs('minPrice=900&maxPrice=920')).toEqual(['linen-shirt']);
    expect(await slugs('maxPrice=300')).toEqual(['coffee-mug']);
    expect(await slugs('q=linen')).toEqual(['linen-shirt']);
    expect(await slugs('q=acme')).toEqual(['linen-shirt']);
    expect(await slugs('q=kettle')).toEqual([]);
  });

  it('sorts and paginates', async () => {
    const { app } = await seed();
    const slugs = async (query) =>
      (await request(app).get(`/api/v1/products?${query}`)).body.data.map((p) => p.slug);
    expect(await slugs('sort=price_asc')).toEqual(['coffee-mug', 'linen-shirt']);
    expect(await slugs('sort=price_desc')).toEqual(['linen-shirt', 'coffee-mug']);
    expect(await slugs('sort=name')).toEqual(['coffee-mug', 'linen-shirt']);
    const page2 = await request(app).get('/api/v1/products?sort=name&limit=1&page=2');
    expect(page2.body.data.map((p) => p.slug)).toEqual(['linen-shirt']);
    expect(page2.body.meta).toMatchObject({ page: 2, total: 2, totalPages: 2 });
  });

  it('validates the query', async () => {
    const { app } = await seed();
    for (const query of [
      'limit=61',
      'page=0',
      'sort=popular',
      'minPrice=10&maxPrice=5',
      'minPrice=-1',
    ]) {
      const res = await request(app).get(`/api/v1/products?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('GET /products/:slug', () => {
  it('returns an active product with active variants and availability flags only', async () => {
    const { app } = await seed();
    const res = await request(app).get('/api/v1/products/linen-shirt');
    expect(res.status).toBe(200);
    const product = res.body.data;
    expect(product.categories).toEqual([expect.objectContaining({ slug: 'shirts' })]);
    expect(product.options).toEqual([{ name: 'Size', values: ['S', 'M', 'L'] }]);
    expect(product.variants.map((v) => [v.sku, v.available, v.lowStock])).toEqual([
      ['LIN-S', true, true],
      ['LIN-M', false, false],
    ]);
    expect(JSON.stringify(product)).not.toMatch(/stockOnHand|lowStockThreshold|hasBeenOrdered/);
  });

  it('hides drafts, archived products and unknown slugs', async () => {
    const { app, admin, mug } = await seed();
    expect((await request(app).get('/api/v1/products/draft-kettle')).status).toBe(404);
    expect((await request(app).get('/api/v1/products/nope')).status).toBe(404);
    await admin.post(`/api/v1/admin/products/${mug.id}/status`).send({ status: 'archived' });
    expect((await request(app).get('/api/v1/products/coffee-mug')).status).toBe(404);
    expect((await request(app).get('/api/v1/products/Bad_Slug!')).status).toBe(400);
  });
});
