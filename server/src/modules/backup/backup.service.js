import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { hashIp } from '../../utils/crypto.js';
import { readLines, TABLES, tooLarge, UPLOAD_LIMITS, USERS } from './backup.format.js';
import { backupFilter, openBackup, toChunks } from './backup.export.js';
import { checkBackup } from './backup.check.js';
import { newRestoreId, OTHER_SERVERS_GRACE_MS, restoreBackup } from './backup.restore.js';

const PHOTO_CHECKS_AT_ONCE = 8;
const MAX_LISTED_PHOTOS = 100;

/** Backup and restore for the admin page, on the app's own database connection. */
export function createBackupService({
  auditLogs,
  ipHashSecret,
  restoreLock,
  storage,
  logger,
  limits = UPLOAD_LIMITS,
  graceMs = OTHER_SERVERS_GRACE_MS,
}) {
  const { connection } = mongoose;
  const open = () => openBackup({ client: connection.getClient(), db: connection.db });
  /** The restore running on this server, for tests. */
  let current = Promise.resolve();

  /** Streams a backup into `res`. If it fails half-way, the connection breaks off. */
  async function download(res, { actor, context }) {
    await restoreLock.assertUnlocked();
    const backup = await open();
    try {
      res.set({
        'Content-Type': 'application/gzip',
        'Content-Disposition': 'attachment; filename="backup.jsonl.gz"',
        'Cache-Control': 'no-store',
      });
      // On an error pipeline() destroys `res`, so the browser sees a failed download.
      await pipeline(Readable.from(toChunks(backup.lines())), createGzip(), res);
    } finally {
      await backup.close();
    }
    await auditLogs.record(
      {
        actor,
        action: 'backup.downloaded',
        entityType: 'store',
        entityId: 'store',
        summary: 'Downloaded a backup',
      },
      context,
    );
  }

  const currentAdmins = () =>
    connection.db
      .collection(USERS)
      .find({ role: 'admin' }, { projection: { email: 1 } })
      .toArray();

  /** Checks a whole file without changing anything, and compares it with today's data. */
  async function check(filePath) {
    await restoreLock.assertUnlocked();
    const { header, counts } = await checkBackup(readLines(createReadStream(filePath), limits), {
      currentAdmins: await currentAdmins(),
    });
    const tables = [];
    for (const { name, label } of TABLES) {
      const now = await connection.db.collection(name).countDocuments(backupFilter(name));
      tables.push({ name, label, now, backup: counts[name] });
    }
    return { createdAt: header.createdAt, tables, wayBackProblem: await findWayBackProblem() };
  }

  /**
   * Whether a backup of today's data could itself be restored. Old or hand-edited records might
   * break a rule, and that must be known before they are replaced. Null when all is well.
   */
  async function findWayBackProblem() {
    const backup = await open();
    async function* measured() {
      let bytes = 0;
      for await (const line of backup.lines()) {
        bytes += line.length + 1;
        if (bytes > limits.maxUnzippedBytes) throw tooLarge();
        yield line;
      }
    }
    try {
      await checkBackup(measured());
      return null;
    } catch (err) {
      if (err instanceof ApiError) return err.message;
      throw err;
    } finally {
      await backup.close();
    }
  }

  /** Takes the lock and restores in the background; getStatus() tells how it goes. */
  async function startRestore(filePath, { actor, context }, { onEnd } = {}) {
    const restoreId = newRestoreId();
    await restoreLock.acquire(restoreId);
    current = restoreBackup({
      db: connection.db,
      lock: restoreLock,
      restoreId,
      acquired: true,
      filePath,
      limits,
      graceMs,
      hooks: service.hooks,
      auditEntry: {
        actorType: 'admin',
        actorId: actor.id,
        actorEmail: actor.email,
        requestId: context.requestId,
        ipHash: hashIp(ipHashSecret, context.ip),
      },
    })
      .then(
        () => {
          logger.info({ restoreId }, 'Backup restored');
          return checkPhotos(restoreId);
        },
        (err) => {
          // Database errors can quote records, so only their kind is logged.
          const reason = err instanceof ApiError ? err.code : `${err.name} ${err.code ?? ''}`;
          logger.error({ restoreId, reason }, 'Restore failed');
        },
      )
      .catch((err) => logger.warn({ reason: err.name }, 'Could not check the restored photos'))
      .finally(() => onEnd?.());
    return { restoreId };
  }

  /** Photos are not in the backup: lists products whose photo is no longer stored. */
  async function checkPhotos(restoreId) {
    if (!storage.exists) return;
    await restoreLock.annotate(restoreId, { photos: { state: 'checking' } });
    const products = await connection.db
      .collection('products')
      .find({ 'images.0': { $exists: true } })
      .project({ name: 1, images: 1 })
      .toArray();
    const queue = products.flatMap(({ _id, name, images }) =>
      images.map((image) => ({ productId: String(_id), name, image })),
    );
    const missing = [];
    let unknown = 0;
    const work = async () => {
      for (let entry = queue.pop(); entry; entry = queue.pop()) {
        const found = await storage.exists(entry.image).catch(() => null);
        if (found === null) unknown += 1;
        if (found === false) missing.push({ productId: entry.productId, name: entry.name });
      }
    };
    await Promise.all(Array.from({ length: PHOTO_CHECKS_AT_ONCE }, work));
    await restoreLock.annotate(restoreId, {
      photos: {
        state: 'done',
        missing: missing.slice(0, MAX_LISTED_PHOTOS),
        missingCount: missing.length,
        unknown,
      },
    });
  }

  async function getStatus() {
    const state = await restoreLock.read({ fresh: true });
    return {
      state: state.state,
      restoreId: state.restoreId ?? null,
      phase: state.phase ?? null,
      loaded: state.loaded ?? 0,
      total: state.total ?? 0,
      finishedAt: state.finishedAt ?? null,
      error: state.error ?? null,
      result: state.state === 'done' ? state.result : null,
      photos: state.photos ?? null,
    };
  }

  const service = {
    download,
    check,
    startRestore,
    getStatus,
    limits,
    /** Tests only: runs code at chosen moments of a restore. */
    hooks: {},
    settled: () => current,
  };
  return service;
}
