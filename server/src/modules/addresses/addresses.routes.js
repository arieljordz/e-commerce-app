import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/authenticate.js';
import { idParamsSchema } from '../../utils/schemas.js';
import { PH_MOBILE_PATTERN } from './address.model.js';

const required = (max, label) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
// Optional text: empty string or null clears it.
const optional = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

const phone = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(PH_MOBILE_PATTERN, 'Enter a PH mobile number like 09171234567'));

const addressFields = {
  label: optional(30),
  recipientName: required(100, 'Recipient name'),
  phone,
  line1: required(150, 'Street address'),
  line2: optional(150),
  barangay: required(100, 'Barangay'),
  city: required(100, 'City or municipality'),
  province: required(100, 'Province'),
  region: required(100, 'Region'),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter a 4-digit postal code'),
  isDefault: z.boolean().optional(),
};

export const createAddressSchema = z.object({
  ...addressFields,
  label: addressFields.label.optional(),
  line2: addressFields.line2.optional(),
});
export const updateAddressSchema = z
  .object(addressFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update' });

/** /api/v1/me/addresses — the signed-in customer's address book. */
export function createAddressesRouter({ authenticate, addressesService }) {
  const router = Router();
  router.use(authenticate, requireRole('customer'));

  router.get('/', async (req, res) => {
    res.json({ data: await addressesService.list(req.user._id) });
  });

  router.post('/', validate({ body: createAddressSchema }), async (req, res) => {
    res.status(201).json({ data: await addressesService.create(req.user._id, req.validated.body) });
  });

  router.patch(
    '/:id',
    validate({ params: idParamsSchema, body: updateAddressSchema }),
    async (req, res) => {
      const { params, body } = req.validated;
      res.json({ data: await addressesService.update(req.user._id, params.id, body) });
    },
  );

  router.post('/:id/default', validate({ params: idParamsSchema }), async (req, res) => {
    res.json({ data: await addressesService.setDefault(req.user._id, req.validated.params.id) });
  });

  router.delete('/:id', validate({ params: idParamsSchema }), async (req, res) => {
    await addressesService.remove(req.user._id, req.validated.params.id);
    res.status(204).end();
  });

  return router;
}
