import { randomUUID } from 'node:crypto';
import { test as base, expect } from '@playwright/test';
import { ADMIN, API, BASE_URL, PASSWORD } from './constants.js';

export { expect };

// A 1×1 PNG that browsers can really decode.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export const ADDRESS = {
  recipientName: 'Juan Dela Cruz',
  phone: '09171234567',
  line1: '123 Rizal St.',
  barangay: 'Poblacion',
  city: 'Makati',
  province: 'Metro Manila',
  region: 'NCR',
  postalCode: '1210',
};

export const uniqueTag = () => randomUUID().slice(0, 8).toUpperCase();
export const uniqueEmail = () => `shopper-${randomUUID()}@example.com`;

/** Calls the API and returns `data`, failing with the API's own message. */
export async function api(request, method, path, data, options = {}) {
  const response = await request.fetch(`${API}${path}`, { method, data, ...options });
  if (!response.ok()) {
    throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()).data;
}

const signInAsAdmin = (request) =>
  api(request, 'POST', '/auth/login', { email: ADMIN.email, password: ADMIN.password });

/**
 * Creates a customer and signs them in. With `page.request` the browser is signed in too,
 * because it shares its cookies with the page.
 */
export async function registerCustomer(request) {
  const customer = { name: 'Juan Dela Cruz', email: uniqueEmail(), password: PASSWORD };
  await api(request, 'POST', '/auth/register', { ...customer, privacyConsent: true });
  return customer;
}

/** Places a cash-on-delivery order through the API, for tests that start from an order. */
export async function placeCodOrder(request, product, { quantity = 1 } = {}) {
  const address = await api(request, 'POST', '/me/addresses', ADDRESS);
  await api(request, 'POST', '/cart/items', { variantId: product.variants[0].id, quantity });
  const choice = { addressId: address.id, paymentMethod: 'cod' };
  const quote = await api(request, 'POST', '/checkout/preview', choice);
  const { order } = await api(
    request,
    'POST',
    '/orders',
    { ...choice, expectedTotalCentavos: quote.totalCentavos },
    { headers: { 'Idempotency-Key': randomUUID() } },
  );
  return order;
}

/** Admin actions that prepare a test. What a test is about goes through the pages instead. */
function createStore(request) {
  const getProduct = (id) => api(request, 'GET', `/admin/products/${id}`);
  const createCategory = (name = `Category ${uniqueTag()}`) =>
    api(request, 'POST', '/admin/categories', { name });

  return {
    createCategory,

    /** A published product with one variant of `stock` units, unless `variants` are given. */
    async createProduct({
      name = `Mug ${uniqueTag()}`,
      categoryId,
      priceCentavos = 25000,
      stock = 10,
      options = [],
      variants = [{ priceCentavos, initialStock: stock }],
      publish = true,
    } = {}) {
      const { id, version } = await api(request, 'POST', '/admin/products', {
        name,
        categoryIds: [categoryId ?? (await createCategory()).id],
      });
      const path = `/admin/products/${id}`;
      if (options.length) await api(request, 'PUT', `${path}/options`, { version, options });
      await api(request, 'POST', `${path}/variants`, {
        variants: variants.map((variant) => ({ sku: `E2E-${uniqueTag()}`, ...variant })),
      });
      await api(request, 'POST', `${path}/images`, undefined, {
        multipart: { image: { name: 'photo.png', mimeType: 'image/png', buffer: PNG } },
      });
      if (publish) await api(request, 'POST', `${path}/status`, { status: 'active' });
      return getProduct(id);
    },

    /** Units on hand of a product with a single variant. */
    stockOf: async (product) => (await getProduct(product.id)).variants[0].stockOnHand,

    createVoucher: (voucher) =>
      api(request, 'POST', '/admin/vouchers', { isActive: true, perUserLimit: 1, ...voucher }),
  };
}

export const test = base.extend({
  /** Prepares products, vouchers and so on, signed in as the admin. */
  store: async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ baseURL: BASE_URL });
    await signInAsAdmin(request);
    await use(createStore(request));
    await request.dispose();
  },

  /** A second browser session next to `page`, signed in as the admin. */
  adminPage: async ({ browser }, use) => {
    const context = await browser.newContext();
    await signInAsAdmin(context.request);
    await use(await context.newPage());
    await context.close();
  },
});
