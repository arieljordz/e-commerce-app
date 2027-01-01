import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const FORM_OVERHEAD_BYTES = 16 * 1024;

const tooLarge = (maxBytes) =>
  new ApiError(
    413,
    'BACKUP_TOO_LARGE',
    `The backup file is larger than ${Math.floor(maxBytes / 1024 / 1024)} MB. Use the server command to restore it.`,
  );

/**
 * Accepts one backup file in the multipart field `file` and saves it in a private temporary
 * folder. Sets req.backupFile = { path, remove() }; the route must call remove().
 * `check(req)` runs when the file begins, with the fields sent before it in req.body.
 */
export function backupUpload({ maxBytes, check }) {
  return async function receiveBackup(req, res, next) {
    if (Number(req.get('content-length')) > maxBytes + FORM_OVERHEAD_BYTES) {
      throw tooLarge(maxBytes);
    }
    // mkdtemp makes a folder that only this system user can open.
    const directory = await mkdtemp(path.join(tmpdir(), 'store-restore-'));
    const remove = () => rm(directory, { recursive: true, force: true }).catch(() => {});

    const parse = multer({
      storage: multer.diskStorage({
        destination: directory,
        filename: (_r, _f, cb) => cb(null, 'upload'),
      }),
      limits: { fileSize: maxBytes, files: 1, fields: 4, fieldSize: 4096, parts: 5 },
      fileFilter(_req, _file, cb) {
        Promise.resolve(check?.(req)).then(
          () => cb(null, true),
          (err) => cb(err),
        );
      },
    }).single('file');

    try {
      await new Promise((resolve, reject) => {
        parse(req, res, (err) => (err ? reject(err) : resolve()));
      });
      if (!req.file) {
        // Without a file, `check` has not run yet: answer about the fields first.
        await check?.(req);
        throw ApiError.badRequest('Choose a backup file');
      }
    } catch (err) {
      await remove();
      if (err?.name === 'MulterError') {
        throw err.code === 'LIMIT_FILE_SIZE'
          ? tooLarge(maxBytes)
          : new ApiError(400, 'INVALID_UPLOAD', 'Upload one backup file in the "file" field');
      }
      if (/^(Multipart|Unexpected end of form|Malformed)/.test(err?.message ?? '')) {
        throw new ApiError(400, 'INVALID_UPLOAD', 'The upload is incomplete. Try again.');
      }
      throw err;
    }
    req.backupFile = { path: req.file.path, remove };
    next();
  };
}
