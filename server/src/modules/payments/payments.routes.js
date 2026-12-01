import express, { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/authenticate.js';
import { ApiError } from '../../utils/ApiError.js';
import { Payment } from './payment.model.js';
import { Order } from '../orders/order.model.js';

/**
 * POST /api/v1/payments/webhooks/:provider — called by the gateway, not the SPA.
 * Mounted before express.json(): the signature is computed over the raw bytes.
 */
export function createWebhookRouter({ paymentsService, logger }) {
  const router = Router();
  router.post('/:provider', express.raw({ type: () => true, limit: '256kb' }), async (req, res) => {
    const result = await paymentsService.handleWebhook(req.params.provider, {
      rawBody: req.body,
      headers: req.headers,
    });
    if (result.status === 401) {
      logger?.warn({ provider: req.params.provider }, 'Webhook signature rejected');
      return res
        .status(401)
        .json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid signature' } });
    }
    // Gateways expect a quick 2xx with a JSON body.
    res.status(200).json({ received: true });
  });
  return router;
}

const sessionParams = z.object({ sessionId: z.string().regex(/^sbx_[a-f0-9]{24}$/) });
const outcomeBody = z.object({ outcome: z.enum(['paid', 'failed']) });

/**
 * Development-only stand-in for the gateway's hosted page (PAYMENT_PROVIDER=sandbox).
 * The customer can only act on checkouts of their own orders. "Paying" sends a
 * signed webhook through the normal webhook handler.
 */
export function createSandboxRouter({ authenticate, paymentsService, provider }) {
  const router = Router();
  router.use(authenticate, requireRole('customer'));

  async function ownSession(req) {
    const payment = await Payment.findOne({
      provider: 'sandbox',
      providerPaymentId: req.validated.params.sessionId,
    }).lean();
    const order =
      payment && (await Order.findOne({ _id: payment.orderId, userId: req.user._id }).lean());
    if (!order) throw ApiError.notFound('Checkout not found');
    return { payment, order };
  }

  router.get('/:sessionId', validate({ params: sessionParams }), async (req, res) => {
    const { payment, order } = await ownSession(req);
    res.json({
      data: {
        orderNumber: order.orderNumber,
        amountCentavos: payment.amountCentavos,
        currency: payment.currency,
        channel: payment.channel,
        status: payment.status,
      },
    });
  });

  router.post(
    '/:sessionId/complete',
    validate({ params: sessionParams, body: outcomeBody }),
    async (req, res) => {
      const { payment, order } = await ownSession(req);
      const event = provider.simulateEvent({
        providerPaymentId: payment.providerPaymentId,
        outcome: req.validated.body.outcome,
      });
      await paymentsService.handleWebhook('sandbox', event);
      res.json({ data: { orderNumber: order.orderNumber } });
    },
  );
  return router;
}
