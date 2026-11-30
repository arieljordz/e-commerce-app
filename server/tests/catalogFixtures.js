import request from 'supertest';
import { User } from '../src/modules/users/user.model.js';

// Smallest byte sequences that pass the image type check.
export const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
export const JPEG_BYTES = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
export const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBP'),
  Buffer.alloc(32),
]);
export const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');

let counter = 0;

async function registeredAgent(app, role) {
  counter += 1;
  const email = `${role}${counter}@example.com`;
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({
    name: `${role} ${counter}`,
    email,
    password: 'a long enough password',
    privacyConsent: true,
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status}`);
  if (role === 'admin') await User.updateOne({ email }, { $set: { role: 'admin' } });
  return agent;
}

export const adminAgent = (app) => registeredAgent(app, 'admin');
export const customerAgent = (app) => registeredAgent(app, 'customer');

export async function createCategory(admin, body) {
  const res = await admin.post('/api/v1/admin/categories').send(body);
  if (res.status !== 201) throw new Error(`category: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

/**
 * Creates a product with options, variants and an image, optionally publishing it.
 * variants: [{ optionValues, sku, priceCentavos, initialStock, ... }]
 */
export async function createProduct(
  admin,
  {
    categoryIds,
    name = 'Cotton Shirt',
    options = [],
    variants,
    image = true,
    publish = true,
    ...rest
  },
) {
  let res = await admin.post('/api/v1/admin/products').send({ name, categoryIds, ...rest });
  if (res.status !== 201) throw new Error(`product: ${res.status} ${JSON.stringify(res.body)}`);
  let product = res.body.data;

  if (options.length) {
    res = await admin
      .put(`/api/v1/admin/products/${product.id}/options`)
      .send({ version: product.version, options });
    if (res.status !== 200) throw new Error(`options: ${res.status} ${JSON.stringify(res.body)}`);
  }
  if (variants?.length) {
    res = await admin.post(`/api/v1/admin/products/${product.id}/variants`).send({ variants });
    if (res.status !== 201) throw new Error(`variants: ${res.status} ${JSON.stringify(res.body)}`);
  }
  if (image) {
    res = await admin
      .post(`/api/v1/admin/products/${product.id}/images`)
      .attach('image', PNG_BYTES, 'shirt.png');
    if (res.status !== 201) throw new Error(`image: ${res.status} ${JSON.stringify(res.body)}`);
  }
  if (publish) {
    res = await admin
      .post(`/api/v1/admin/products/${product.id}/status`)
      .send({ status: 'active' });
    if (res.status !== 200) throw new Error(`publish: ${res.status} ${JSON.stringify(res.body)}`);
  }
  res = await admin.get(`/api/v1/admin/products/${product.id}`);
  product = res.body.data;
  return product;
}
