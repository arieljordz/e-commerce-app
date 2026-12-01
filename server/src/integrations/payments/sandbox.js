import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Local fake gateway for development and tests (refused in production by config).
 * Its "hosted checkout" is the client's /checkout/sandbox page, which asks the API
 * to simulate the gateway's signed webhook. It goes through exactly the same
 * webhook handling as a real provider.
 */
export function createSandboxProvider({ appUrl }) {
  // Per-process signing secret: only this process can sign sandbox events.
  const secret = randomBytes(32).toString('hex');
  // Simulated gateway state, for reconciliation.
  const sessions = new Map();

  const sign = (rawBody) => createHmac('sha256', secret).update(rawBody).digest('hex');

  return {
    key: 'sandbox',
    livemode: false,

    async createCheckout({ payment, channel }) {
      const providerPaymentId = `sbx_${randomBytes(12).toString('hex')}`;
      sessions.set(providerPaymentId, {
        status: 'pending',
        amountCentavos: payment.amountCentavos,
        currency: payment.currency,
        channel,
      });
      return {
        providerPaymentId,
        checkoutUrl: `${appUrl}/checkout/sandbox?session=${providerPaymentId}`,
      };
    },

    verifyWebhook({ rawBody, headers }) {
      const given = String(headers['x-sandbox-signature'] ?? '');
      const expected = sign(rawBody);
      return (
        given.length === expected.length &&
        timingSafeEqual(Buffer.from(given), Buffer.from(expected))
      );
    },

    parseWebhook({ rawBody }) {
      const event = JSON.parse(rawBody.toString('utf8'));
      return {
        eventId: event.id,
        type: event.type,
        livemode: false,
        outcome:
          event.type === 'payment.paid'
            ? 'paid'
            : event.type === 'payment.failed'
              ? 'failed'
              : 'ignored',
        providerPaymentId: event.sessionId,
        amountCentavos: event.amountCentavos,
        currency: event.currency,
        providerReference: event.reference ?? null,
      };
    },

    async getPaymentStatus({ providerPaymentId }) {
      const session = sessions.get(providerPaymentId);
      if (session?.status === 'paid') {
        return {
          status: 'paid',
          amountCentavos: session.amountCentavos,
          currency: session.currency,
          providerReference: session.reference,
        };
      }
      return { status: session?.status === 'expired' ? 'expired' : 'pending' };
    },

    async expireCheckout({ providerPaymentId }) {
      const session = sessions.get(providerPaymentId);
      if (session && session.status === 'pending') session.status = 'expired';
    },

    /** Builds the signed webhook the gateway would send. Used by the sandbox route and tests. */
    simulateEvent({ providerPaymentId, outcome, amountCentavos, currency }) {
      const session = sessions.get(providerPaymentId);
      const reference = `sbxpay_${randomBytes(6).toString('hex')}`;
      if (session && outcome === 'paid') Object.assign(session, { status: 'paid', reference });
      const rawBody = Buffer.from(
        JSON.stringify({
          id: `sbxevt_${randomBytes(8).toString('hex')}`,
          type: outcome === 'paid' ? 'payment.paid' : 'payment.failed',
          sessionId: providerPaymentId,
          amountCentavos: amountCentavos ?? session?.amountCentavos,
          currency: currency ?? session?.currency ?? 'PHP',
          reference,
        }),
      );
      return { rawBody, headers: { 'x-sandbox-signature': sign(rawBody) } };
    },

    /** Test helper: mark a session paid at the "gateway" without sending a webhook. */
    markPaidSilently(providerPaymentId) {
      const session = sessions.get(providerPaymentId);
      if (session) Object.assign(session, { status: 'paid', reference: 'sbxpay_silent' });
    },
  };
}
