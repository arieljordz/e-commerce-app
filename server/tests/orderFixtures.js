import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { buildTestApp, capturingEmailService } from './helpers.js';
import { adminAgent, createCategory, createProduct, customerAgent } from './catalogFixtures.js';

export const addressBody = {
  recipientName: 'Juan Dela Cruz',
  phone: '09171234567',
  line1: '123 Rizal St.',
  barangay: 'Poblacion',
  city: 'Makati',
  province: 'Metro Manila',
  region: 'NCR',
  postalCode: '1210',
};

/**
 * A store with one product (₱250.00, `stock` units), a ₱150 flat shipping fee and,
 * with `online`, the sandbox payment gateway switched on.
 */
export async function storeSetup({
  stock = 10,
  priceCentavos = 25000,
  online = false,
  env = {},
  backup = { graceMs: 0 },
} = {}) {
  const email = capturingEmailService();
  const app = buildTestApp(
    { ...(online && { PAYMENT_PROVIDER: 'sandbox' }), ...env },
    {
      emailService: email,
      rateLimits: { register: { windowMs: 60_000, limit: 1000 } },
      backup,
    },
  );
  const admin = await adminAgent(app);
  const { version } = (await admin.get('/api/v1/admin/store-settings')).body.data;
  const settings = await admin
    .patch('/api/v1/admin/store-settings')
    .send({ version, shippingFeeCentavos: 15000, ...(online && { onlinePaymentEnabled: true }) });
  if (settings.status !== 200) throw new Error(JSON.stringify(settings.body));
  const tag = randomUUID().slice(0, 6).toUpperCase();
  const category = await createCategory(admin, { name: `Kitchen ${tag}` });
  const product = await createProduct(admin, {
    name: `Mug ${tag}`,
    categoryIds: [category.id],
    variants: [{ sku: `MUG-${tag}`, priceCentavos, initialStock: stock }],
  });
  return {
    app,
    admin,
    email,
    product,
    variant: product.variants[0],
    services: app.locals.services,
  };
}

/** A customer with a saved address and, optionally, items in the cart. */
export async function shopper(app, { variantId, quantity = 2 } = {}) {
  const agent = await customerAgent(app);
  agent.addressId = (await agent.post('/api/v1/me/addresses').send(addressBody)).body.data.id;
  if (variantId) await agent.post('/api/v1/cart/items').send({ variantId, quantity });
  return agent;
}

export async function previewFor(agent, body = {}) {
  return agent
    .post('/api/v1/checkout/preview')
    .send({ addressId: agent.addressId, paymentMethod: 'cod', ...body });
}

/** Places an order from the cart at the previewed total. */
export async function placeOrder(agent, body = {}) {
  const quote = (await previewFor(agent, body)).body.data;
  return agent
    .post('/api/v1/orders')
    .set('Idempotency-Key', randomUUID())
    .send({
      addressId: agent.addressId,
      paymentMethod: 'cod',
      expectedTotalCentavos: quote.totalCentavos,
      ...body,
    });
}

/** Confirms an online order through a signed sandbox webhook. */
export async function payOnline(app, placed) {
  const provider = app.locals.services.paymentProvider;
  const session = new URL(placed.body.data.payment.checkoutUrl).searchParams.get('session');
  const { rawBody, headers } = provider.simulateEvent({
    providerPaymentId: session,
    outcome: 'paid',
  });
  return request(app)
    .post('/api/v1/payments/webhooks/sandbox')
    .set('Content-Type', 'application/json')
    .set(headers)
    .send(rawBody.toString('utf8'));
}

/** Moves an order through admin transitions, failing loudly on any refusal. */
export async function advance(admin, orderNumber, steps) {
  let res;
  for (const step of steps) {
    const body = typeof step === 'string' ? { to: step } : step;
    res = await admin.post(`/api/v1/admin/orders/${orderNumber}/transitions`).send(body);
    if (res.status !== 200) {
      throw new Error(`${body.to}: ${res.status} ${JSON.stringify(res.body)}`);
    }
  }
  return res;
}
