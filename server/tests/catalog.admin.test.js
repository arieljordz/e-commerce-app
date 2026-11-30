import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { useTestDatabase } from './support/database.js';
import { buildTestApp, memoryStorage } from './helpers.js';
import {
  PNG_BYTES,
  SVG_BYTES,
  adminAgent,
  createCategory,
  createProduct,
  customerAgent,
} from './catalogFixtures.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';
import { InventoryMovement } from '../src/modules/inventory/inventoryMovement.model.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { Product } from '../src/modules/products/product.model.js';
import { MAX_IMAGE_BYTES } from '../src/middleware/imageUpload.js';

useTestDatabase();

const shirtOptions = [
  { name: 'Color', values: ['Red', 'Blue'] },
  { name: 'Size', values: ['S', 'M'] },
];

async function setup() {
  const storage = memoryStorage();
  const app = buildTestApp({}, { storage });
  const admin = await adminAgent(app);
  const category = await createCategory(admin, { name: 'Clothing' });
  return { app, admin, storage, category };
}

describe('admin authorization', () => {
  it('rejects anonymous users and customers on every admin route', async () => {
    const app = buildTestApp();
    const customer = await customerAgent(app);
    for (const [method, path] of [
      ['get', '/api/v1/admin/categories'],
      ['post', '/api/v1/admin/categories'],
      ['get', '/api/v1/admin/products'],
      ['post', '/api/v1/admin/products'],
      ['patch', '/api/v1/admin/variants/0123456789abcdef01234567'],
    ]) {
      expect((await request(app)[method](path).send({})).status).toBe(401);
      expect((await customer[method](path).send({})).status).toBe(403);
    }
  });
});

describe('admin categories', () => {
  it('creates, nests (two levels), updates and audits categories', async () => {
    const { admin, category } = await setup();
    expect(category).toMatchObject({ name: 'Clothing', slug: 'clothing', parentId: null });

    const child = await createCategory(admin, { name: 'T-Shirts', parentId: category.id });
    const tooDeep = await admin
      .post('/api/v1/admin/categories')
      .send({ name: 'V-Necks', parentId: child.id });
    expect(tooDeep.status).toBe(409);
    expect(tooDeep.body.error.code).toBe('CATEGORY_TOO_DEEP');

    const dup = await admin.post('/api/v1/admin/categories').send({ name: 'X', slug: 'clothing' });
    expect(dup.body.error.code).toBe('SLUG_TAKEN');

    const renamed = await admin
      .patch(`/api/v1/admin/categories/${category.id}`)
      .send({ name: 'Apparel', sortOrder: 3 });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data).toMatchObject({ name: 'Apparel', slug: 'clothing', sortOrder: 3 });

    const tree = await admin.get('/api/v1/admin/categories');
    expect(tree.body.data[0].children[0].slug).toBe('t-shirts');

    const actions = await AuditLog.find({ entityType: 'category' }).distinct('action');
    expect(actions.sort()).toEqual(['category.created', 'category.updated']);
  });

  it('only deletes categories with no children and no products', async () => {
    const { admin, category } = await setup();
    const child = await createCategory(admin, { name: 'Shoes', parentId: category.id });
    await createProduct(admin, { categoryIds: [child.id], publish: false, image: false });

    const parentDelete = await admin.delete(`/api/v1/admin/categories/${category.id}`);
    expect(parentDelete.body.error.code).toBe('CATEGORY_HAS_CHILDREN');
    const childDelete = await admin.delete(`/api/v1/admin/categories/${child.id}`);
    expect(childDelete.body.error.code).toBe('CATEGORY_IN_USE');

    const unused = await createCategory(admin, { name: 'Unused' });
    expect((await admin.delete(`/api/v1/admin/categories/${unused.id}`)).status).toBe(204);
  });
});

describe('admin products', () => {
  it('creates a draft with a generated slug and strips unknown fields', async () => {
    const { admin, category } = await setup();
    const res = await admin.post('/api/v1/admin/products').send({
      name: 'Café Mug',
      categoryIds: [category.id],
      status: 'active',
      priceMinCentavos: 1,
      tags: ['Kitchen', 'kitchen'],
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      slug: 'cafe-mug',
      status: 'draft',
      priceMinCentavos: null,
      tags: ['kitchen'],
      version: 0,
      variants: [],
    });

    const again = await admin
      .post('/api/v1/admin/products')
      .send({ name: 'Cafe Mug', categoryIds: [category.id] });
    expect(again.body.data.slug).toMatch(/^cafe-mug-[0-9a-f]{6}$/);

    const badCategory = await admin
      .post('/api/v1/admin/products')
      .send({ name: 'X', categoryIds: ['0123456789abcdef01234567'] });
    expect(badCategory.status).toBe(400);
  });

  it('rejects stale versions and locks the slug after publishing', async () => {
    const { admin, category } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      variants: [{ sku: 'MUG-1', priceCentavos: 25000, initialStock: 3 }],
    });

    const ok = await admin
      .patch(`/api/v1/admin/products/${product.id}`)
      .send({ version: product.version, description: 'Holds coffee', brand: 'Acme' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.version).toBe(product.version + 1);

    const stale = await admin
      .patch(`/api/v1/admin/products/${product.id}`)
      .send({ version: product.version, name: 'Overwritten' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    const slug = await admin
      .patch(`/api/v1/admin/products/${product.id}`)
      .send({ version: ok.body.data.version, slug: 'new-url' });
    expect(slug.body.error.code).toBe('SLUG_LOCKED');
  });

  it('requires a variant and an image to publish, and follows allowed status changes', async () => {
    const { admin, category } = await setup();
    const res = await admin
      .post('/api/v1/admin/products')
      .send({ name: 'Lamp', categoryIds: [category.id] });
    const id = res.body.data.id;

    const incomplete = await admin
      .post(`/api/v1/admin/products/${id}/status`)
      .send({ status: 'active' });
    expect(incomplete.status).toBe(409);
    expect(incomplete.body.error.code).toBe('PRODUCT_INCOMPLETE');
    expect(incomplete.body.error.details).toHaveLength(2);

    await admin
      .post(`/api/v1/admin/products/${id}/variants`)
      .send({ variants: [{ sku: 'LAMP-1', priceCentavos: 99900 }] });
    await admin.post(`/api/v1/admin/products/${id}/images`).attach('image', PNG_BYTES, 'lamp.png');

    const published = await admin
      .post(`/api/v1/admin/products/${id}/status`)
      .send({ status: 'active' });
    expect(published.status).toBe(200);
    expect(published.body.data).toMatchObject({ status: 'active', slugEditable: false });
    expect(published.body.data.publishedAt).toBeTruthy();

    const toDraft = await admin
      .post(`/api/v1/admin/products/${id}/status`)
      .send({ status: 'draft' });
    expect(toDraft.body.error.code).toBe('INVALID_STATE_TRANSITION');
    const archived = await admin
      .post(`/api/v1/admin/products/${id}/status`)
      .send({ status: 'archived' });
    expect(archived.body.data.status).toBe('archived');
  });

  it('lists with search by name or exact SKU, status filter and pagination', async () => {
    const { admin, category } = await setup();
    await createProduct(admin, {
      categoryIds: [category.id],
      name: 'Blue Kettle',
      variants: [{ sku: 'KET-01', priceCentavos: 120000 }],
    });
    await createProduct(admin, {
      categoryIds: [category.id],
      name: 'Toaster',
      publish: false,
      image: false,
    });

    const byName = await admin.get('/api/v1/admin/products?q=kettle');
    expect(byName.body.data.map((p) => p.name)).toEqual(['Blue Kettle']);
    const bySku = await admin.get('/api/v1/admin/products?q=ket-01');
    expect(bySku.body.data.map((p) => p.name)).toEqual(['Blue Kettle']);
    const drafts = await admin.get('/api/v1/admin/products?status=draft&limit=1');
    expect(drafts.body.data.map((p) => p.name)).toEqual(['Toaster']);
    expect(drafts.body.meta).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
    expect((await admin.get('/api/v1/admin/products?q=(')).status).toBe(200);
  });
});

describe('options and variants', () => {
  it('creates a variant matrix with opening stock movements, price range and audit in one go', async () => {
    const { admin, category } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      options: shirtOptions,
      publish: false,
      variants: [
        {
          optionValues: [
            { name: 'color', value: 'red' },
            { name: 'size', value: 's' },
          ],
          sku: 'sh-red-s',
          priceCentavos: 49900,
          initialStock: 10,
        },
        {
          optionValues: [
            { name: 'Color', value: 'Red' },
            { name: 'Size', value: 'M' },
          ],
          sku: 'SH-RED-M',
          priceCentavos: 54900,
          initialStock: 0,
        },
      ],
    });
    expect(product.priceMinCentavos).toBe(49900);
    expect(product.priceMaxCentavos).toBe(54900);
    expect(product.variants[0]).toMatchObject({
      sku: 'SH-RED-S',
      optionKey: 'color=red|size=s',
      optionValues: [
        { name: 'Color', value: 'Red' },
        { name: 'Size', value: 'S' },
      ],
      stockOnHand: 10,
    });

    // Only non-zero opening stock is a movement.
    const movements = await InventoryMovement.find().lean();
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      sku: 'SH-RED-S',
      type: 'initial',
      quantityDelta: 10,
      stockAfter: 10,
    });
    expect(await AuditLog.countDocuments({ action: 'variant.created' })).toBe(1);

    const dupCombo = await admin.post(`/api/v1/admin/products/${product.id}/variants`).send({
      variants: [
        {
          optionValues: [
            { name: 'Color', value: 'RED' },
            { name: 'Size', value: 'S' },
          ],
          sku: 'OTHER-1',
          priceCentavos: 1,
        },
      ],
    });
    expect(dupCombo.body.error.code).toBe('VARIANT_EXISTS');
    const dupSku = await admin.post(`/api/v1/admin/products/${product.id}/variants`).send({
      variants: [
        {
          optionValues: [
            { name: 'Color', value: 'Blue' },
            { name: 'Size', value: 'S' },
          ],
          sku: 'SH-RED-S',
          priceCentavos: 1,
        },
      ],
    });
    expect(dupSku.body.error.code).toBe('SKU_TAKEN');
    const badValue = await admin.post(`/api/v1/admin/products/${product.id}/variants`).send({
      variants: [
        {
          optionValues: [
            { name: 'Color', value: 'Green' },
            { name: 'Size', value: 'S' },
          ],
          sku: 'SH-GRN-S',
          priceCentavos: 1,
        },
      ],
    });
    expect(badValue.status).toBe(400);
  });

  it('rolls back the whole batch when one variant fails inside the transaction', async () => {
    const { admin, category } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      options: shirtOptions,
      publish: false,
      image: false,
    });
    // Simulate a race: another request takes this SKU after the pre-check.
    await ProductVariant.collection.insertOne({
      sku: 'RACE-1',
      productId: product.id,
      optionKey: 'other',
    });
    const original = ProductVariant.findOne.bind(ProductVariant);
    ProductVariant.findOne = () => ({ lean: async () => null });
    try {
      const res = await admin.post(`/api/v1/admin/products/${product.id}/variants`).send({
        variants: [
          {
            optionValues: [
              { name: 'Color', value: 'Blue' },
              { name: 'Size', value: 'S' },
            ],
            sku: 'OK-1',
            priceCentavos: 100,
            initialStock: 5,
          },
          {
            optionValues: [
              { name: 'Color', value: 'Blue' },
              { name: 'Size', value: 'M' },
            ],
            sku: 'RACE-1',
            priceCentavos: 100,
            initialStock: 5,
          },
        ],
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('SKU_TAKEN');
    } finally {
      ProductVariant.findOne = original;
    }
    expect(await ProductVariant.countDocuments({ sku: 'OK-1' })).toBe(0);
    expect(await InventoryMovement.countDocuments()).toBe(0);
    expect((await Product.findById(product.id)).priceMinCentavos).toBeNull();
  });

  it('a simple product takes exactly one variant without option values', async () => {
    const { admin, category } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      variants: [{ sku: 'MUG-1', priceCentavos: 25000 }],
    });
    expect(product.variants[0].optionKey).toBe('default');
    const second = await admin
      .post(`/api/v1/admin/products/${product.id}/variants`)
      .send({ variants: [{ sku: 'MUG-2', priceCentavos: 25000 }] });
    expect(second.body.error.code).toBe('VARIANT_EXISTS');
  });

  it('only allows adding option values once variants exist', async () => {
    const { admin, category } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      options: shirtOptions,
      publish: false,
      image: false,
      variants: [
        {
          optionValues: [
            { name: 'Color', value: 'Red' },
            { name: 'Size', value: 'S' },
          ],
          sku: 'SH-1',
          priceCentavos: 100,
        },
      ],
    });
    const url = `/api/v1/admin/products/${product.id}/options`;

    const removeValue = await admin.put(url).send({
      version: product.version,
      options: [{ name: 'Color', values: ['Red'] }, shirtOptions[1]],
    });
    expect(removeValue.body.error.code).toBe('OPTIONS_LOCKED');
    const rename = await admin.put(url).send({
      version: product.version,
      options: [{ name: 'Colour', values: ['Red', 'Blue'] }, shirtOptions[1]],
    });
    expect(rename.body.error.code).toBe('OPTIONS_LOCKED');

    const add = await admin.put(url).send({
      version: product.version,
      options: [{ name: 'color', values: ['red', 'Blue', 'Green'] }, shirtOptions[1]],
    });
    expect(add.status).toBe(200);
    // Stored spelling of existing names and values is kept.
    expect(add.body.data.options[0]).toEqual({ name: 'Color', values: ['Red', 'Blue', 'Green'] });

    const dupValues = await admin.put(url).send({
      version: add.body.data.version,
      options: [{ name: 'Color', values: ['Red', 'red'] }],
    });
    expect(dupValues.status).toBe(400);
  });

  it('updates variants: compare-at above price, SKU locked once ordered, last active variant kept', async () => {
    const { admin, category } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      variants: [{ sku: 'MUG-1', priceCentavos: 25000, initialStock: 2 }],
    });
    const variantUrl = `/api/v1/admin/variants/${product.variants[0].id}`;

    const price = await admin
      .patch(variantUrl)
      .send({ priceCentavos: 30000, compareAtPriceCentavos: 35000 });
    expect(price.status).toBe(200);
    expect((await Product.findById(product.id)).priceMinCentavos).toBe(30000);

    const lowCompare = await admin.patch(variantUrl).send({ priceCentavos: 40000 });
    expect(lowCompare.status).toBe(400);
    const clear = await admin
      .patch(variantUrl)
      .send({ compareAtPriceCentavos: null, priceCentavos: 40000 });
    expect(clear.body.data).toMatchObject({ compareAtPriceCentavos: null, priceCentavos: 40000 });

    const lastActive = await admin.patch(variantUrl).send({ isActive: false });
    expect(lastActive.body.error.code).toBe('LAST_ACTIVE_VARIANT');

    const stockIgnored = await admin.patch(variantUrl).send({ sku: 'mug-001', stockOnHand: 999 });
    expect(stockIgnored.body.data).toMatchObject({ sku: 'MUG-001', stockOnHand: 2 });

    await ProductVariant.updateOne({ _id: product.variants[0].id }, { hasBeenOrdered: true });
    const locked = await admin.patch(variantUrl).send({ sku: 'MUG-002' });
    expect(locked.body.error.code).toBe('SKU_LOCKED');
    expect(await AuditLog.countDocuments({ action: 'variant.updated' })).toBe(3);
  });
});

describe('product images', () => {
  it('uploads checked images, reorders, edits alt text and removes them from storage', async () => {
    const { admin, category, storage } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      variants: [{ sku: 'MUG-1', priceCentavos: 25000 }],
    });
    const url = `/api/v1/admin/products/${product.id}/images`;

    const second = await admin
      .post(url)
      .field('alt', 'Side view')
      .attach('image', PNG_BYTES, 'side.png');
    expect(second.status).toBe(201);
    const [first, side] = second.body.data.images;
    expect(side.alt).toBe('Side view');
    expect(storage.files.size).toBe(2);

    const reordered = await admin.put(`${url}/order`).send({ imageIds: [side.id, first.id] });
    expect(reordered.body.data.images.map((i) => i.id)).toEqual([side.id, first.id]);
    const partial = await admin.put(`${url}/order`).send({ imageIds: [side.id] });
    expect(partial.status).toBe(400);

    const alt = await admin.patch(`${url}/${first.id}`).send({ alt: 'Front' });
    expect(alt.body.data.images[1].alt).toBe('Front');

    const removed = await admin.delete(`${url}/${side.id}`);
    expect(removed.body.data.images).toHaveLength(1);
    expect(storage.files.size).toBe(1);

    // An active product keeps at least one image.
    const last = await admin.delete(`${url}/${first.id}`);
    expect(last.body.error.code).toBe('IMAGE_REQUIRED');
  });

  it('rejects disguised, oversized and missing files without storing anything', async () => {
    const { admin, category, storage } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      publish: false,
      image: false,
    });
    const url = `/api/v1/admin/products/${product.id}/images`;

    const svg = await admin
      .post(url)
      .attach('image', SVG_BYTES, { filename: 'x.png', contentType: 'image/png' });
    expect(svg.status).toBe(415);
    expect(svg.body.error.code).toBe('UNSUPPORTED_IMAGE_TYPE');

    const big = Buffer.concat([PNG_BYTES, Buffer.alloc(MAX_IMAGE_BYTES)]);
    const tooBig = await admin.post(url).attach('image', big, 'big.png');
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe('FILE_TOO_LARGE');

    const missing = await admin.post(url).field('alt', 'nothing');
    expect(missing.status).toBe(400);
    const wrongField = await admin.post(url).attach('photo', PNG_BYTES, 'x.png');
    expect(wrongField.body.error.code).toBe('INVALID_UPLOAD');
    expect(storage.files.size).toBe(0);
  });

  it('caps images at 10 and deletes the upload when it cannot be attached', async () => {
    const { admin, category, storage } = await setup();
    const product = await createProduct(admin, {
      categoryIds: [category.id],
      publish: false,
      image: false,
    });
    const url = `/api/v1/admin/products/${product.id}/images`;
    for (let i = 0; i < 10; i += 1) {
      expect((await admin.post(url).attach('image', PNG_BYTES, 'x.png')).status).toBe(201);
    }
    const eleventh = await admin.post(url).attach('image', PNG_BYTES, 'x.png');
    expect(eleventh.body.error.code).toBe('IMAGE_LIMIT_REACHED');

    // Concurrent uploads that pass the first check are stopped by the conditional push.
    await Product.updateOne({ _id: product.id }, { $pop: { images: 1 } });
    const results = await Promise.all(
      [1, 2, 3].map(() => admin.post(url).attach('image', PNG_BYTES, 'x.png')),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await Product.findById(product.id)).images).toHaveLength(10);
    // 10 attached + 1 removed by $pop (still stored) = 11; rejected uploads were deleted.
    expect(storage.files.size).toBe(11);
  });
});
