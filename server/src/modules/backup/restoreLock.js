import { setTimeout as sleep } from 'node:timers/promises';
import { ApiError } from '../../utils/ApiError.js';

// One document says whether a restore is running and how far it is. It lives in the database, so
// every server sees it, and it is never part of a backup.
export const MAINTENANCE = 'maintenance';
const ID = 'restore';
export const HEARTBEAT_MS = 5_000;
/** Without a heartbeat for this long, the server doing the restore is taken to have stopped. */
export const STALE_MS = 30_000;
const READ_CACHE_MS = 2_000;
const DRAIN_TIMEOUT_MS = 30_000;

// 423 Locked: payment gateways send a webhook again after any answer that is not 2xx.
export const restoreInProgress = () =>
  new ApiError(423, 'RESTORE_IN_PROGRESS', 'A backup is being restored. Try again in a minute.');

/** getDb() returns the database, or undefined while disconnected. */
export function createRestoreLock({ getDb, staleMs = STALE_MS }) {
  const collection = () => getDb().collection(MAINTENANCE);
  const isStale = { $lt: ['$heartbeatAt', { $subtract: ['$$NOW', staleMs] }] };
  const listeners = new Set();
  let cached = null;
  let activeWrites = 0;

  /** Current state; without `fresh` it may be 2 seconds old. */
  async function read({ fresh = false } = {}) {
    if (!fresh && cached && Date.now() - cached.at < READ_CACHE_MS) return cached.state;
    const db = getDb();
    // Times are compared on the database's clock, which all servers share.
    const [document] = db
      ? await db
          .collection(MAINTENANCE)
          .aggregate([{ $match: { _id: ID } }, { $set: { stale: isStale } }])
          .toArray()
      : [];
    const running = document?.state === 'running';
    const state = {
      ...document,
      state: document?.state ?? 'idle',
      dataVersion: document?.dataVersion ?? 0,
      // A swap that began must be finished, so it keeps the lock even if its server stopped.
      locked: running && (document.ready === true || !document.stale),
    };
    const replaced = cached && cached.state.dataVersion !== state.dataVersion;
    cached = { state, at: Date.now() };
    if (replaced) listeners.forEach((listener) => listener());
    return state;
  }

  const isLocked = async () => (await read({ fresh: true })).locked;

  async function assertUnlocked() {
    if (await isLocked()) throw restoreInProgress();
  }

  async function acquire(restoreId, fields = {}) {
    await collection().updateOne(
      { _id: ID },
      { $setOnInsert: { state: 'idle' } },
      { upsert: true },
    );
    const taken = await collection().findOneAndUpdate(
      {
        _id: ID,
        $or: [{ state: { $ne: 'running' } }, { ready: { $ne: true }, $expr: isStale }],
      },
      {
        $set: {
          ...fields,
          state: 'running',
          restoreId,
          ready: false,
          phase: 'loading',
          loaded: 0,
          total: 0,
        },
        $unset: { error: '', result: '', finishedAt: '', photos: '' },
        $currentDate: { heartbeatAt: true, startedAt: true },
      },
    );
    if (!taken) throw restoreInProgress();
    await read({ fresh: true });
  }

  /** Changes the state of a running restore. False when it has ended or was taken over. */
  async function update(restoreId, fields) {
    const result = await collection().updateOne(
      { _id: ID, restoreId, state: 'running' },
      { $set: fields, $currentDate: { heartbeatAt: true } },
    );
    await read({ fresh: true });
    return result.matchedCount === 1;
  }

  /** Adds something to the outcome of a restore that has ended. */
  async function annotate(restoreId, fields) {
    await collection().updateOne({ _id: ID, restoreId }, { $set: fields });
  }

  /** Claims a restore whose server stopped. Only one server succeeds. */
  async function takeOver({ restoreId, heartbeatAt }) {
    const result = await collection().updateOne(
      { _id: ID, restoreId, state: 'running', heartbeatAt },
      { $currentDate: { heartbeatAt: true } },
    );
    return result.modifiedCount === 1;
  }

  /** Counts a change in progress on this server; call the returned function when it ends. */
  function beginWrite() {
    activeWrites += 1;
    let ended = false;
    return () => {
      if (!ended) activeWrites -= 1;
      ended = true;
    };
  }

  /** Waits until changes that started before the lock have ended on this server. */
  async function drain() {
    const deadline = Date.now() + DRAIN_TIMEOUT_MS;
    while (activeWrites > 0) {
      if (Date.now() > deadline) {
        throw new ApiError(409, 'STORE_BUSY', 'The store is busy. Try again in a minute.');
      }
      await sleep(25);
    }
  }

  /** Runs a background job that changes data, or skips it while a restore is running. */
  async function runUnlessLocked(job) {
    const end = beginWrite();
    try {
      return (await isLocked()) ? undefined : await job();
    } finally {
      end();
    }
  }

  return {
    read,
    isLocked,
    assertUnlocked,
    acquire,
    update,
    annotate,
    takeOver,
    beginWrite,
    drain,
    runUnlessLocked,
    /** Called when this server notices that the data was replaced. */
    onDataReplaced: (listener) => listeners.add(listener),
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// The restore itself, and staying signed in or signing out while it runs.
const BACKUP_PATH = /^\/admin\/backup(\/|$)/i;
const SESSION_PATH = /^\/auth\/(refresh|logout)\/?$/i;

/**
 * Refuses every change while a restore is running, and tells clients which data they are
 * looking at (X-Data-Version), so that open devices reload after a restore.
 */
export function createRestoreGate(restoreLock) {
  return async function restoreGate(req, res, next) {
    // Liveness must not depend on the database.
    if (/^\/health(\/|$)/i.test(req.path)) return next();

    const isRead = SAFE_METHODS.has(req.method);
    const isBackup = BACKUP_PATH.test(req.path);
    // Counted before the lock is read, so a restore that starts now waits for this request.
    if (!isRead && !isBackup) res.once('close', restoreLock.beginWrite());

    const state = await restoreLock.read({ fresh: !isRead });
    res.set('X-Data-Version', String(state.dataVersion));
    if (state.locked && !isRead && !isBackup && !SESSION_PATH.test(req.path)) {
      res.set('Retry-After', '60');
      throw restoreInProgress();
    }
    next();
  };
}
