import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { backupUpload } from '../../middleware/backupUpload.js';
import { ApiError } from '../../utils/ApiError.js';
import { adminContext } from '../audit-logs/adminContext.js';

const passwordField = z.string().min(1, 'Enter your password').max(1024);
const downloadSchema = z.object({ password: passwordField });
const restoreSchema = z.object({
  password: passwordField,
  confirm: z.literal('RESTORE', { error: 'Type RESTORE to confirm' }),
});

/** /api/v1/admin/backup — the admin router has already checked the role. */
export function createAdminBackupRouter({ backupService, restoreLock, authService, rateLimits }) {
  const router = Router();

  async function confirmPassword(req, password) {
    if (await authService.isPasswordOf(req.user._id, password)) return;
    // Counted by rateLimits.confirmPassword; the same answer as when changing a password.
    req.res.locals.wrongPassword = true;
    throw new ApiError(400, 'INVALID_PASSWORD', 'Your password is incorrect', [
      { path: 'password', message: 'Your password is incorrect' },
    ]);
  }

  async function refuseDuringRestore(_req, _res, next) {
    await restoreLock.assertUnlocked();
    next();
  }

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (_req, res) => {
    const { maxFileBytes } = backupService.limits;
    res.json({ data: { maxFileBytes, restore: await backupService.getStatus() } });
  });

  // POST, so that the password is in the body and never in an address.
  router.post(
    '/download',
    rateLimits.confirmPassword,
    validate({ body: downloadSchema }),
    async (req, res) => {
      await confirmPassword(req, req.validated.body.password);
      try {
        await backupService.download(res, adminContext(req));
      } catch (err) {
        if (!res.headersSent) throw err;
        req.log.warn({ reason: err.code ?? err.name }, 'Backup download broke off');
        res.destroy();
      }
    },
  );

  const upload = (check) => backupUpload({ maxBytes: backupService.limits.maxFileBytes, check });

  router.post('/check', refuseDuringRestore, upload(), async (req, res) => {
    try {
      res.json({ data: await backupService.check(req.backupFile.path) });
    } finally {
      await req.backupFile.remove();
    }
  });

  router.post(
    '/restore',
    rateLimits.confirmPassword,
    refuseDuringRestore,
    // The fields come before the file, so a wrong password is refused before anything is saved.
    upload(async (req) => {
      const { password } = restoreSchema.parse(req.body ?? {});
      await confirmPassword(req, password);
    }),
    async (req, res) => {
      const { path, remove } = req.backupFile;
      try {
        const started = await backupService.startRestore(path, adminContext(req), {
          onEnd: remove,
        });
        res.status(202).json({ data: started });
      } catch (err) {
        await remove();
        throw err;
      }
    },
  );

  return router;
}
