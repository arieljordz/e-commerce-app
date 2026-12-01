import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { idParamsSchema, paginationSchema } from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { VOUCHER_CODE_PATTERN, VOUCHER_TYPES } from './voucher.model.js';

const money = z.number().int().min(1).max(1_000_000_000);
const nullableMoney = money.nullable();
const nullableDate = z.coerce.date().nullable();

const fields = {
  code: z.string().trim().toUpperCase().regex(VOUCHER_CODE_PATTERN, 'Use 4–20 letters and numbers'),
  description: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .transform((value) => value || null),
  type: z.enum(VOUCHER_TYPES),
  amountCentavos: nullableMoney,
  percentBasisPoints: z.number().int().min(1).max(10_000).nullable(),
  maxDiscountCentavos: nullableMoney,
  minSubtotalCentavos: nullableMoney,
  startsAt: nullableDate,
  endsAt: nullableDate,
  usageLimit: z.number().int().min(1).max(1_000_000).nullable(),
  perUserLimit: z.number().int().min(1).max(100),
  isActive: z.boolean(),
};

function checkTerms(value, ctx) {
  if (value.type === 'fixed' && !value.amountCentavos) {
    ctx.addIssue({
      code: 'custom',
      path: ['amountCentavos'],
      message: 'Enter the discount amount',
    });
  }
  if (value.type === 'percentage' && !value.percentBasisPoints) {
    ctx.addIssue({ code: 'custom', path: ['percentBasisPoints'], message: 'Enter the percentage' });
  }
  if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end must be after the start' });
  }
}

export const createVoucherSchema = z
  .object({
    ...fields,
    description: fields.description.optional(),
    amountCentavos: fields.amountCentavos.optional(),
    percentBasisPoints: fields.percentBasisPoints.optional(),
    maxDiscountCentavos: fields.maxDiscountCentavos.optional(),
    minSubtotalCentavos: fields.minSubtotalCentavos.optional(),
    startsAt: fields.startsAt.optional(),
    endsAt: fields.endsAt.optional(),
    usageLimit: fields.usageLimit.optional(),
    perUserLimit: fields.perUserLimit.default(1),
    isActive: fields.isActive.default(true),
  })
  .superRefine(checkTerms);

// The type cannot change on update (create a new voucher instead); the terms
// are re-checked against the stored type by the model.
export const updateVoucherSchema = z
  .object(fields)
  .omit({ type: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update')
  .superRefine((value, ctx) => {
    if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The end must be after the start',
      });
    }
  });

const listQuery = z.object({
  q: z.string().trim().max(20).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  ...paginationSchema({ defaultLimit: 50, maxLimit: 100 }),
});

/** Admin: /api/v1/admin/vouchers */
export function createAdminVouchersRouter({ vouchersService }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await vouchersService.list(req.validated.query));
  });

  router.post('/', validate({ body: createVoucherSchema }), async (req, res) => {
    res
      .status(201)
      .json({ data: await vouchersService.create(req.validated.body, adminContext(req)) });
  });

  router.get('/:id', validate({ params: idParamsSchema }), async (req, res) => {
    res.json({ data: await vouchersService.get(req.validated.params.id) });
  });

  router.patch(
    '/:id',
    validate({ params: idParamsSchema, body: updateVoucherSchema }),
    async (req, res) => {
      const { params, body } = req.validated;
      res.json({ data: await vouchersService.update(params.id, body, adminContext(req)) });
    },
  );

  return router;
}
