import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { idParamsSchema, objectIdSchema, paginationSchema } from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import { emailSchema, nameSchema, passwordSchema } from '../auth/auth.schemas.js';
import { User, toPublicUser } from '../users/user.model.js';
import { ApiError } from '../../utils/ApiError.js';

/** /api/v1/admin/dashboard */
export function createDashboardRouter({ dashboardService }) {
  const router = Router();
  router.get('/', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await dashboardService.summary() });
  });
  return router;
}

const customersQuery = z.object({
  q: z.string().trim().max(254).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  ...paginationSchema({ defaultLimit: 20, maxLimit: 100 }),
});

/** /api/v1/admin/customers */
export function createAdminCustomersRouter({ adminCustomersService }) {
  const router = Router();

  router.get('/', validate({ query: customersQuery }), async (req, res) => {
    res.json(await adminCustomersService.list(req.validated.query));
  });

  router.get('/:id', validate({ params: idParamsSchema }), async (req, res) => {
    res.json({ data: await adminCustomersService.get(req.validated.params.id) });
  });

  router.post(
    '/:id/status',
    validate({ params: idParamsSchema, body: z.object({ isActive: z.boolean() }) }),
    async (req, res) => {
      const { params, body } = req.validated;
      res.json({ data: await adminCustomersService.setStatus(params.id, body, adminContext(req)) });
    },
  );

  return router;
}

/** /api/v1/admin/admins — list and create admin accounts. */
export function createAdminAdminsRouter({ usersService }) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const admins = await User.find({ role: 'admin' }).sort({ createdAt: 1 }).lean();
    res.json({
      data: admins.map((admin) => ({
        ...toPublicUser(admin),
        isActive: admin.isActive,
        lastLoginAt: admin.lastLoginAt ?? null,
      })),
    });
  });

  router.post(
    '/',
    validate({
      body: z.object({ name: nameSchema, email: emailSchema, password: passwordSchema }),
    }),
    async (req, res) => {
      const { actor } = adminContext(req);
      try {
        const { user } = await usersService.createAdmin(req.validated.body, { actor });
        res.status(201).json({ data: { ...toPublicUser(user), isActive: user.isActive } });
      } catch (err) {
        // Customers are never silently promoted from the admin screen.
        if (err?.code === 'EMAIL_TAKEN') {
          throw ApiError.conflict(
            'EMAIL_TAKEN',
            'This email belongs to a customer account. Use a different email for the admin.',
          );
        }
        throw err;
      }
    },
  );

  return router;
}

const auditQuery = z.object({
  entityType: z.string().trim().max(50).optional(),
  entityId: z.string().trim().max(64).optional(),
  actorId: objectIdSchema.optional(),
  action: z.string().trim().max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  ...paginationSchema({ defaultLimit: 50, maxLimit: 100 }),
});

/** /api/v1/admin/audit-logs */
export function createAuditLogsRouter({ auditLogs }) {
  const router = Router();
  router.get('/', validate({ query: auditQuery }), async (req, res) => {
    res.json(await auditLogs.list(req.validated.query));
  });
  return router;
}
