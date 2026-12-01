import { createHmac, timingSafeEqual } from 'node:crypto';

// PayMongo Checkout Sessions (hosted checkout) for GCash and Maya.
// Reference: docs.paymongo.com — create/retrieve/expire a checkout session,
// webhook events and "Securing a webhook" (checked 2026-12-01).

const CHANNEL_TO_METHOD = { gcash: 'gcash', maya: 'paymaya' };
const TIMEOUT_MS = 15_000;

export class PaymentProviderError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'PaymentProviderError';
    this.status = status;
    this.code = code;
  }
}

/** "t=…,te=…,li=…" → { t, te, li } */
function parseSignatureHeader(header) {
  const parts = {};
  for (const piece of String(header ?? '').split(',')) {
    const index = piece.indexOf('=');
    if (index > 0) parts[piece.slice(0, index).trim()] = piece.slice(index + 1).trim();
  }
  return parts;
}

function safeEqualHex(a, b) {
  if (!/^[0-9a-f]+$/i.test(a ?? '') || !/^[0-9a-f]+$/i.test(b ?? '')) return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Sum of the session's payments that PayMongo reports as paid. */
function paidPayments(session) {
  const payments = (session?.attributes?.payments ?? []).filter(
    (p) => p?.attributes?.status === 'paid',
  );
  return {
    paid: payments.length > 0,
    amountCentavos: payments.reduce((total, p) => total + (p.attributes.amount ?? 0), 0),
    currency: payments[0]?.attributes?.currency ?? null,
    providerReference: payments[0]?.id ?? null,
  };
}

export function createPaymongoProvider({ secretKey, webhookSecret, apiUrl, fetchImpl = fetch }) {
  const livemode = secretKey.startsWith('sk_live_');
  const authorization = `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`;

  async function call(method, path, body) {
    let response;
    try {
      response = await fetchImpl(`${apiUrl}${path}`, {
        method,
        headers: {
          Authorization: authorization,
          Accept: 'application/json',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new PaymentProviderError(`PayMongo request failed: ${err.name}`);
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      // PayMongo errors: { errors: [{ code, detail }] }. Never log the request body.
      const first = payload?.errors?.[0];
      throw new PaymentProviderError(
        `PayMongo ${response.status}: ${String(first?.detail ?? 'request rejected').slice(0, 200)}`,
        { status: response.status, code: first?.code },
      );
    }
    return payload;
  }

  return {
    key: 'paymongo',
    livemode,

    /** One line item for the order total, so the gateway amount always equals the order. */
    async createCheckout({ order, payment, channel, successUrl, cancelUrl }) {
      const method = CHANNEL_TO_METHOD[channel];
      if (!method) throw new PaymentProviderError(`Unsupported channel ${channel}`);
      const payload = await call('POST', '/v1/checkout_sessions', {
        data: {
          attributes: {
            line_items: [
              {
                name: `Order ${order.orderNumber}`,
                amount: payment.amountCentavos,
                currency: payment.currency,
                quantity: 1,
              },
            ],
            payment_method_types: [method],
            success_url: successUrl,
            cancel_url: cancelUrl,
            reference_number: order.orderNumber,
            description: `Order ${order.orderNumber}`,
            send_email_receipt: false,
            show_line_items: true,
            show_description: true,
            // Metadata values must be strings.
            metadata: { orderNumber: order.orderNumber, paymentId: String(payment._id) },
          },
        },
      });
      const id = payload?.data?.id;
      const checkoutUrl = payload?.data?.attributes?.checkout_url;
      if (!id || !checkoutUrl) throw new PaymentProviderError('PayMongo returned no checkout URL');
      return { providerPaymentId: id, checkoutUrl };
    },

    /**
     * Paymongo-Signature: "t=<ts>,te=<test sig>,li=<live sig>". The signature is
     * HMAC-SHA256(webhook secret, "<t>.<raw body>"); te is used in test mode, li in live mode.
     * Replays are handled by event-id deduplication, not by a timestamp window
     * (PayMongo retries deliveries for hours and documents no tolerance).
     */
    verifyWebhook({ rawBody, headers }) {
      const { t, te, li } = parseSignatureHeader(headers['paymongo-signature']);
      if (!t) return false;
      const expected = createHmac('sha256', webhookSecret)
        .update(`${t}.${rawBody.toString('utf8')}`)
        .digest('hex');
      return safeEqualHex(livemode ? li : te, expected);
    },

    /** Normalizes an event. Only a paid checkout session moves money state. */
    parseWebhook({ rawBody }) {
      const body = JSON.parse(rawBody.toString('utf8'));
      const event = body?.data;
      const type = event?.attributes?.type ?? null;
      const resource = event?.attributes?.data;
      const base = { eventId: event?.id ?? null, type, livemode: event?.attributes?.livemode };
      if (type === 'checkout_session.payment.paid' && resource?.id) {
        const paid = paidPayments(resource);
        return {
          ...base,
          outcome: paid.paid ? 'paid' : 'ignored',
          providerPaymentId: resource.id,
          amountCentavos: paid.amountCentavos,
          currency: paid.currency,
          providerReference: paid.providerReference,
        };
      }
      return { ...base, outcome: 'ignored', providerPaymentId: resource?.id ?? null };
    },

    /** Reconciliation: asks PayMongo for the session's current state. */
    async getPaymentStatus({ providerPaymentId }) {
      const payload = await call(
        'GET',
        `/v1/checkout_sessions/${encodeURIComponent(providerPaymentId)}`,
      );
      const session = payload?.data;
      const paid = paidPayments(session);
      if (paid.paid) return { status: 'paid', ...paid };
      return { status: session?.attributes?.status === 'expired' ? 'expired' : 'pending' };
    },

    /** Best effort: PayMongo refuses (400) when the session is already paid, pending or expired. */
    async expireCheckout({ providerPaymentId }) {
      await call('POST', `/v1/checkout_sessions/${encodeURIComponent(providerPaymentId)}/expire`);
    },
  };
}
