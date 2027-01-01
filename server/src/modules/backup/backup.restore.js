import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import mongoose from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { AuditLog } from '../audit-logs/auditLog.model.js';
import { PasswordResetToken } from '../auth/passwordResetToken.model.js';
import { Session } from '../auth/session.model.js';
import { badFile, readLines, TABLES, USERS } from './backup.format.js';
import { EXACT_TYPES } from './backup.export.js';
import { checkBackup } from './backup.check.js';
import { createRestoreLock, HEARTBEAT_MS } from './restoreLock.js';
import { resetInProgress } from './restore.reset.js';

// How a restore stays all or nothing. Atlas ends long transactions, so the data is not loaded in
// one. Instead:
//   1. load: the backup goes into temporary collections, with the indexes of the real ones.
//      A failure or a stopped server leaves the real data as it was.
//   2. ready: once everything is loaded, a mark is saved (`ready` in the lock document).
//   3. swap: each temporary collection takes the place of the real one. Each step can be
//      repeated, so a server that stops here finishes at the next start (finishInterruptedRestore).
const TEMP_PREFIX = 'restoretmp_';
const BATCH_RECORDS = 500;
const PROGRESS_EVERY_MS = 1_000;
/** Time for changes that began on other servers before the lock to end. */
export const OTHER_SERVERS_GRACE_MS = 5_000;

const NAMESPACE_NOT_FOUND = 26;
const DUPLICATE_KEY = 11000;

const tempName = (restoreId, name) => `${TEMP_PREFIX}${restoreId}_${name}`;
export const newRestoreId = () => randomBytes(6).toString('hex');

/** Creates an empty collection like the real one: same options, its indexes and the model's. */
async function createTemp(db, restoreId, { name, model }) {
  const [info] = await db.listCollections({ name }).toArray();
  const temp = await db.createCollection(tempName(restoreId, name), info?.options ?? {});
  const existing = info ? await db.collection(name).listIndexes().toArray() : [];
  const names = new Set(existing.map((index) => index.name));
  const indexes = existing
    .filter((index) => index.name !== '_id_')
    .map(({ v: _v, ns: _ns, ...index }) => index);
  // Declared in the model but not built yet (production builds them in a separate step).
  for (const [key, options] of model.schema.indexes()) {
    const indexName = options.name ?? Object.entries(key).flat().join('_');
    if (names.has(indexName)) continue;
    const { background: _background, ...rest } = options;
    indexes.push({ ...rest, key, name: indexName });
  }
  // All in one command: much faster than one by one.
  if (indexes.length) await db.command({ createIndexes: temp.collectionName, indexes });
  return temp;
}

async function dropTemps(db, restoreId) {
  for (const { name } of TABLES) await db.dropCollection(tempName(restoreId, name));
}

/** Refuses early when the server reports too little disk space (small Atlas tiers do not). */
async function checkSpace(db, filePath) {
  const { size } = await stat(filePath);
  const { fsTotalSize, fsUsedSize } = await db.stats();
  // Backups shrink about 10 times when zipped.
  if (fsTotalSize && fsUsedSize && fsTotalSize - fsUsedSize < size * 10) throw noSpace();
}

const noSpace = () =>
  new ApiError(
    507,
    'DATABASE_FULL',
    'The database does not have enough free space for a second copy of the data.',
  );

function toUserError(err) {
  if (err instanceof ApiError) return err;
  if (err?.code === DUPLICATE_KEY) {
    return badFile('BACKUP_DUPLICATE', 'The same record is in the file twice.');
  }
  // 14031 = out of disk space; Atlas reports a full free cluster as 8000 "over your space quota".
  if (err?.code === 14031 || /space quota/i.test(err?.message ?? '')) return noSpace();
  return err;
}

/** Online payments that exist today and would not after the restore: to check with the gateway. */
async function findLostPayments(db, temps, since) {
  const PAID = ['paid', 'refund_pending', 'refunded'];
  const orders = db
    .collection('orders')
    .find({ paymentMethod: 'online', paymentStatus: { $in: PAID }, updatedAt: { $gte: since } })
    .project({ orderNumber: 1 });
  const lost = [];
  for await (const order of orders) {
    const kept = await temps.orders.findOne(
      { _id: order._id, paymentStatus: { $in: PAID } },
      { projection: { _id: 1 } },
    );
    if (!kept) lost.push(order.orderNumber);
  }
  return lost;
}

/**
 * Replaces the data of `db` with a backup file. Throws, with the data unchanged, unless it
 * completed. `lock` must come from createRestoreLock for the same database.
 *
 * options: { limits, actor, context, restoreAdmins, graceMs, hooks: { beforeReady, duringSwap } }
 */
export async function restoreBackup({
  db,
  lock,
  restoreId = newRestoreId(),
  filePath,
  limits,
  auditEntry,
  restoreAdmins = false,
  graceMs = OTHER_SERVERS_GRACE_MS,
  acquired = false,
  checkOptions = {},
  hooks = {},
}) {
  if (!acquired) await lock.acquire(restoreId);
  const lockedAt = Date.now();
  const heartbeat = setInterval(() => lock.update(restoreId, {}).catch(() => {}), HEARTBEAT_MS);
  let ready = false;
  try {
    await lock.drain();
    await checkSpace(db, filePath);

    const users = db.collection(USERS);
    const currentAdmins = restoreAdmins
      ? []
      : await users.find({ role: 'admin' }, { projection: { email: 1 } }).toArray();

    let temps;
    // The file is checked again here, record by record, whatever an earlier check said.
    let batch = [];
    let batchTable;
    let loaded = 0;
    let reportedAt = 0;
    const flush = async () => {
      if (!batch.length) return;
      await temps[batchTable].insertMany(batch);
      loaded += batch.length;
      batch = [];
      if (Date.now() - reportedAt > PROGRESS_EVERY_MS) {
        reportedAt = Date.now();
        await lock.update(restoreId, { loaded });
      }
    };
    const { header, counts } = await checkBackup(readLines(createReadStream(filePath), limits), {
      ...checkOptions,
      currentAdmins,
      restoreAdmins,
      async onHeader({ counts: expected }) {
        await lock.update(restoreId, {
          total: Object.values(expected).reduce((sum, count) => sum + count, 0),
        });
        const created = TABLES.map(async (table) => [
          table.name,
          await createTemp(db, restoreId, table),
        ]);
        temps = Object.fromEntries(await Promise.all(created));
      },
      async onRecord(name, record) {
        if (name !== batchTable || batch.length >= BATCH_RECORDS) await flush();
        batchTable = name;
        batch.push(record);
      },
    });
    await flush();

    await lock.update(restoreId, { phase: 'finishing', loaded });
    const cancelledOrders = await resetInProgress(temps);
    const lostPayments = await findLostPayments(db, temps, new Date(header.createdAt));
    await temps[AuditLog.collection.collectionName].insertOne({
      ...auditEntry,
      action: 'backup.restored',
      entityType: 'store',
      entityId: 'store',
      summary: `Restored the backup of ${header.createdAt}`,
      createdAt: new Date(),
      __v: 0,
    });
    if (!restoreAdmins) {
      // Today's admin accounts, exactly as they are, including their passwords.
      const admins = await users.find({ role: 'admin' }, EXACT_TYPES).toArray();
      if (admins.length) await temps[USERS].insertMany(admins);
    }
    await sleep(Math.max(0, graceMs - (Date.now() - lockedAt)));
    await hooks.beforeReady?.();

    const result = {
      backupCreatedAt: header.createdAt,
      counts,
      cancelledOrders: cancelledOrders.slice(0, 100),
      cancelledOrderCount: cancelledOrders.length,
      lostPayments: lostPayments.slice(0, 100),
      lostPaymentCount: lostPayments.length,
    };
    // From here on the restore will complete, now or at the next start of a server.
    ready = await lock.update(restoreId, { ready: true, phase: 'swapping', result });
    if (!ready) throw new Error('Another server took over the restore lock');
    await swapWithRetries({ db, lock, restoreId, duringSwap: hooks.duringSwap });
    return result;
  } catch (cause) {
    const err = toUserError(cause);
    if (!ready) {
      await dropTemps(db, restoreId).catch(() => {}); // or at the next start
      await lock
        .update(restoreId, {
          state: 'failed',
          finishedAt: new Date(),
          error:
            err instanceof ApiError
              ? { code: err.code, message: err.message }
              : { code: 'RESTORE_FAILED', message: 'The restore failed.' },
        })
        .catch(() => {});
    }
    throw err;
  } finally {
    clearInterval(heartbeat);
  }
}

async function swapWithRetries({ db, lock, restoreId, duringSwap }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await swap({ db, lock, restoreId, duringSwap });
      return;
    } catch (err) {
      // E.g. an index build on the real collection, or a short loss of connection.
      if (attempt === 5 || err.stopServer) throw err;
      await sleep(attempt * 1_000);
    }
  }
}

/** Puts the loaded collections in place and signs customers out. Safe to repeat. */
async function swap({ db, lock, restoreId, duringSwap }) {
  for (const { name } of TABLES) {
    try {
      // Replaces the real collection in one step; the indexes come along.
      await db.renameCollection(tempName(restoreId, name), name, { dropTarget: true });
    } catch (err) {
      // Already in place: an earlier attempt got this far.
      if (err.code !== NAMESPACE_NOT_FOUND) throw err;
    }
    await duringSwap?.(name);
  }
  const admins = await db
    .collection(USERS)
    .find({ role: 'admin' }, { projection: { _id: 1 } })
    .toArray();
  const notAnAdmin = { userId: { $nin: admins.map((admin) => admin._id) } };
  await db.collection(Session.collection.collectionName).deleteMany(notAnAdmin);
  await db.collection(PasswordResetToken.collection.collectionName).deleteMany(notAnAdmin);
  await lock.update(restoreId, {
    state: 'done',
    ready: false,
    phase: 'done',
    finishedAt: new Date(),
    // Signs out customers' access tokens and makes open devices reload.
    dataVersion: Date.now(),
  });
}

/**
 * Run before a server accepts requests, and now and then while it runs: finishes a swap that
 * stopped half-way and removes what an unfinished load left behind. With `wait`, gives a server
 * that seems to be working on it the time to finish or to be recognised as stopped.
 */
export async function finishInterruptedRestore({ db, lock, logger, wait = true, pollMs = 1_000 }) {
  let seenHeartbeat;
  for (;;) {
    const state = await lock.read({ fresh: true });
    if (state.state !== 'running') break;
    if (state.stale) {
      if (!(await lock.takeOver(state))) continue;
      if (state.ready) {
        await swapWithRetries({ db, lock, restoreId: state.restoreId });
        logger.warn('Finished a restore that was interrupted');
      } else {
        await lock.update(state.restoreId, {
          state: 'failed',
          finishedAt: new Date(),
          error: {
            code: 'RESTORE_INTERRUPTED',
            message: 'The server stopped during the restore. Nothing was changed.',
          },
        });
        logger.warn('Cleaned up a restore that was interrupted; the data was not changed');
      }
      break;
    }
    if (!wait) return;
    const heartbeat = state.heartbeatAt.getTime();
    // Another server is busy loading; changes are refused until it is done.
    if (!state.ready && seenHeartbeat && heartbeat !== seenHeartbeat) return;
    seenHeartbeat = heartbeat;
    await sleep(pollMs);
  }

  // Listed before the lock is read again, so a restore that starts now keeps its collections.
  const leftovers = await db
    .listCollections({ name: { $regex: `^${TEMP_PREFIX}` } }, { nameOnly: true })
    .toArray();
  if (!leftovers.length) return;
  const { state, restoreId } = await lock.read({ fresh: true });
  for (const { name } of leftovers) {
    if (state === 'running' && name.startsWith(tempName(restoreId, ''))) continue;
    await db.dropCollection(name);
  }
}

/**
 * The startup step of server.js. Uses its own connection: as soon as the normal one opens,
 * Mongoose builds indexes, which would get in the way of a swap.
 */
export async function finishInterruptedRestoreAtStartup({ uri, logger }) {
  const connection = await mongoose
    .createConnection(uri, { serverSelectionTimeoutMS: 10_000 })
    .asPromise();
  try {
    const { db } = connection;
    await finishInterruptedRestore({ db, lock: createRestoreLock({ getDb: () => db }), logger });
  } finally {
    await connection.close();
  }
}
