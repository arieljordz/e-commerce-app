import { createPaymongoProvider } from './paymongo.js';
import { createSandboxProvider } from './sandbox.js';

/**
 * PaymentProvider (ARCHITECTURE §7):
 *   key, livemode
 *   createCheckout({ order, payment, channel, successUrl, cancelUrl }) → { providerPaymentId, checkoutUrl }
 *   verifyWebhook({ rawBody, headers }) → boolean (constant-time)
 *   parseWebhook({ rawBody }) → { eventId, type, outcome: paid|failed|ignored, providerPaymentId,
 *                                amountCentavos?, currency?, providerReference? }
 *   getPaymentStatus({ providerPaymentId }) → { status: paid|pending|expired, ... }
 *   expireCheckout({ providerPaymentId }) → best effort
 *
 * Returns null when online payment is not configured (PAYMENT_PROVIDER=none).
 */
export function createPaymentProvider({ config }) {
  const { provider, paymongo } = config.payments;
  if (provider === 'paymongo') return createPaymongoProvider(paymongo);
  if (provider === 'sandbox') return createSandboxProvider({ appUrl: config.appUrl });
  return null;
}

export { PaymentProviderError } from './paymongo.js';
