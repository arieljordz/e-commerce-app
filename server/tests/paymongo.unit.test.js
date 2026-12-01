import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createPaymongoProvider } from '../src/integrations/payments/paymongo.js';
import { loadEnv } from '../src/config/env.js';

const WEBHOOK_SECRET = 'whsk_testsecret123';

function fakeFetch(responses) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init, body: init.body ? JSON.parse(init.body) : undefined });
    const [status, payload] = responses.shift();
    return new Response(JSON.stringify(payload), { status });
  };
  return { calls, fetchImpl };
}

const provider = (secretKey = 'sk_test_abc123', fetchImpl) =>
  createPaymongoProvider({
    secretKey,
    webhookSecret: WEBHOOK_SECRET,
    apiUrl: 'https://api.paymongo.test',
    fetchImpl,
  });

// Shape from docs.paymongo.com (events, checkout session resource).
const paidEvent = (amount = 65000) => ({
  data: {
    id: 'evt_123',
    type: 'event',
    attributes: {
      type: 'checkout_session.payment.paid',
      livemode: false,
      data: {
        id: 'cs_abc',
        type: 'checkout_session',
        attributes: {
          reference_number: 'ORD-261201-ABC123',
          status: 'active',
          payments: [
            {
              id: 'pay_1',
              type: 'payment',
              attributes: { amount, currency: 'PHP', status: 'paid' },
            },
          ],
        },
      },
    },
  },
});

const sign = (rawBody, t = '1700000000') =>
  createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${rawBody}`).digest('hex');

describe('PayMongo adapter', () => {
  it('creates a checkout session for the order total with the chosen wallet', async () => {
    const { calls, fetchImpl } = fakeFetch([
      [
        200,
        { data: { id: 'cs_abc', attributes: { checkout_url: 'https://checkout.paymongo.com/x' } } },
      ],
    ]);
    const result = await provider('sk_test_abc123', fetchImpl).createCheckout({
      order: { orderNumber: 'ORD-261201-ABC123' },
      payment: { _id: 'p1', amountCentavos: 65000, currency: 'PHP' },
      channel: 'maya',
      successUrl: 'https://shop.test/ok',
      cancelUrl: 'https://shop.test/cancel',
    });
    expect(result).toEqual({
      providerPaymentId: 'cs_abc',
      checkoutUrl: 'https://checkout.paymongo.com/x',
    });
    const [call] = calls;
    expect(call.url).toBe('https://api.paymongo.test/v1/checkout_sessions');
    expect(call.method).toBe('POST');
    expect(call.headers.Authorization).toBe(
      `Basic ${Buffer.from('sk_test_abc123:').toString('base64')}`,
    );
    expect(call.body.data.attributes).toMatchObject({
      line_items: [
        { name: 'Order ORD-261201-ABC123', amount: 65000, currency: 'PHP', quantity: 1 },
      ],
      payment_method_types: ['paymaya'],
      success_url: 'https://shop.test/ok',
      cancel_url: 'https://shop.test/cancel',
      reference_number: 'ORD-261201-ABC123',
      metadata: { orderNumber: 'ORD-261201-ABC123', paymentId: 'p1' },
    });
  });

  it('reports gateway errors without echoing request data', async () => {
    const { fetchImpl } = fakeFetch([
      [400, { errors: [{ code: 'parameter_below_minimum', detail: 'amount is too low' }] }],
    ]);
    await expect(
      provider('sk_test_abc123', fetchImpl).createCheckout({
        order: { orderNumber: 'ORD-1' },
        payment: { _id: 'p', amountCentavos: 1, currency: 'PHP' },
        channel: 'gcash',
      }),
    ).rejects.toMatchObject({
      name: 'PaymentProviderError',
      status: 400,
      code: 'parameter_below_minimum',
    });
  });

  it('verifies the te signature in test mode and li in live mode', () => {
    const raw = JSON.stringify(paidEvent());
    const sig = sign(raw);
    const test = provider('sk_test_abc123');
    const live = provider('sk_live_abc123');
    const rawBody = Buffer.from(raw);
    expect(
      test.verifyWebhook({
        rawBody,
        headers: { 'paymongo-signature': `t=1700000000,te=${sig},li=` },
      }),
    ).toBe(true);
    expect(
      test.verifyWebhook({
        rawBody,
        headers: { 'paymongo-signature': `t=1700000000,te=,li=${sig}` },
      }),
    ).toBe(false);
    expect(
      live.verifyWebhook({
        rawBody,
        headers: { 'paymongo-signature': `t=1700000000,te=,li=${sig}` },
      }),
    ).toBe(true);
    // Tampered body or timestamp, missing header.
    expect(
      test.verifyWebhook({
        rawBody: Buffer.from(raw.replace('65000', '100')),
        headers: { 'paymongo-signature': `t=1700000000,te=${sig},li=` },
      }),
    ).toBe(false);
    expect(
      test.verifyWebhook({
        rawBody,
        headers: { 'paymongo-signature': `t=1700000001,te=${sig},li=` },
      }),
    ).toBe(false);
    expect(test.verifyWebhook({ rawBody, headers: {} })).toBe(false);
  });

  it('normalizes a paid checkout session event and ignores others', () => {
    const p = provider();
    expect(p.parseWebhook({ rawBody: Buffer.from(JSON.stringify(paidEvent())) })).toEqual({
      eventId: 'evt_123',
      type: 'checkout_session.payment.paid',
      livemode: false,
      outcome: 'paid',
      providerPaymentId: 'cs_abc',
      amountCentavos: 65000,
      currency: 'PHP',
      providerReference: 'pay_1',
    });
    const other = paidEvent();
    other.data.attributes.type = 'payment.refunded';
    expect(p.parseWebhook({ rawBody: Buffer.from(JSON.stringify(other)) }).outcome).toBe('ignored');
  });

  it('reads the session status for reconciliation', async () => {
    const { calls, fetchImpl } = fakeFetch([
      [200, { data: paidEvent().data.attributes.data }],
      [200, { data: { id: 'cs_x', attributes: { status: 'expired', payments: [] } } }],
    ]);
    const p = provider('sk_test_abc123', fetchImpl);
    expect(await p.getPaymentStatus({ providerPaymentId: 'cs_abc' })).toMatchObject({
      status: 'paid',
      amountCentavos: 65000,
    });
    expect(await p.getPaymentStatus({ providerPaymentId: 'cs_x' })).toEqual({ status: 'expired' });
    expect(calls[0]).toMatchObject({
      url: 'https://api.paymongo.test/v1/checkout_sessions/cs_abc',
      method: 'GET',
    });
  });

  it('requires PayMongo secrets and refuses the sandbox in production', () => {
    const base = {
      CLIENT_ORIGIN: 'http://localhost:5173',
      MONGODB_URI: 'mongodb://127.0.0.1/x',
      ACCESS_TOKEN_SECRET: 'x'.repeat(32),
      IP_HASH_SECRET: 'y'.repeat(32),
    };
    expect(() => loadEnv({ ...base, PAYMENT_PROVIDER: 'paymongo' })).toThrow(/PAYMONGO_SECRET_KEY/);
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        STORAGE_PROVIDER: 'local',
        PAYMENT_PROVIDER: 'sandbox',
      }),
    ).toThrow(/sandbox payment provider cannot be used in production/);
    const config = loadEnv({
      ...base,
      PAYMENT_PROVIDER: 'paymongo',
      PAYMONGO_SECRET_KEY: 'sk_test_abc',
      PAYMONGO_WEBHOOK_SECRET: 'whsk_abc',
    });
    expect(config.payments.paymongo.apiUrl).toBe('https://api.paymongo.com');
  });
});
