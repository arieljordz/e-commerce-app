import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { centavosSchema } from '../../utils/schemas.js';

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const updateSettingsSchema = z.object({
  version: z.number().int().min(0),
  storeName: z.string().trim().min(1).max(100).optional(),
  contactEmail: z
    .union([z.email().max(254), z.literal(''), z.null()])
    .transform((value) => (value ? value.toLowerCase() : null))
    .optional(),
  contactPhone: optionalText(30).optional(),
  shippingFeeCentavos: centavosSchema.max(10_000_000).optional(),
  freeShippingThresholdCentavos: centavosSchema.min(1).nullable().optional(),
  codEnabled: z.boolean().optional(),
  codMaxOrderTotalCentavos: centavosSchema.min(1).optional(),
  onlinePaymentEnabled: z.boolean().optional(),
  onlinePaymentHoldMinutes: z.number().int().min(10).max(120).optional(),
});

/**
 * /api/v1/store — public store details for the storefront footer and policy pages.
 * Only customer-facing fields; payment and internal settings stay admin-only.
 */
export function createPublicStoreRouter({ storeSettingsService }) {
  const router = Router();
  // Returning to an open page asks this; the answer that counts is the X-Data-Version header.
  router.get('/version', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: { ok: true } });
  });
  router.get('/', async (_req, res) => {
    const s = storeSettingsService.toDto(await storeSettingsService.get());
    res.set('Cache-Control', 'public, max-age=60');
    res.json({
      data: {
        storeName: s.storeName,
        contactEmail: s.contactEmail,
        contactPhone: s.contactPhone,
        currency: s.currency,
        shippingFeeCentavos: s.shippingFeeCentavos,
        freeShippingThresholdCentavos: s.freeShippingThresholdCentavos,
        codEnabled: s.codEnabled,
        codMaxOrderTotalCentavos: s.codMaxOrderTotalCentavos,
        // Whether customers can pay online now; why it is off stays admin-only.
        onlinePaymentEnabled: s.onlinePaymentEnabled && s.onlinePaymentConfigured,
      },
    });
  });
  return router;
}

/** /api/v1/admin/store-settings */
export function createAdminSettingsRouter({ storeSettingsService }) {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json({ data: storeSettingsService.toDto(await storeSettingsService.get()) });
  });

  router.patch('/', validate({ body: updateSettingsSchema }), async (req, res) => {
    res.json({ data: await storeSettingsService.update(req.validated.body, adminContext(req)) });
  });

  return router;
}
