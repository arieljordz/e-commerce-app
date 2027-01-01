import { gunzipSync, gzipSync } from 'node:zlib';
import mongoose from 'mongoose';
import { EJSON, TABLES, USERS } from '../src/modules/backup/backup.format.js';
import { EXACT_TYPES } from '../src/modules/backup/backup.export.js';

export const PASSWORD = 'a long enough password'; // the one of catalogFixtures.js
export const DOWNLOAD = '/api/v1/admin/backup/download';
export const CHECK = '/api/v1/admin/backup/check';
export const RESTORE = '/api/v1/admin/backup/restore';

const asBuffer = (res, done) => {
  const parts = [];
  res.on('data', (part) => parts.push(part));
  res.on('end', () => done(null, Buffer.concat(parts)));
};

/** Downloads a backup as the admin page does; returns the file's bytes. */
export async function downloadBackup(admin) {
  const res = await admin.post(DOWNLOAD).send({ password: PASSWORD }).buffer(true).parse(asBuffer);
  if (res.status !== 200) throw new Error(`download: ${res.status} ${res.body}`);
  return res.body;
}

export const checkFile = (admin, file) => admin.post(CHECK).attach('file', file, 'b.jsonl.gz');

export const postRestore = (admin, file, { password = PASSWORD, confirm = 'RESTORE' } = {}) =>
  admin
    .post(RESTORE)
    .field('password', password)
    .field('confirm', confirm)
    .attach('file', file, 'b.jsonl.gz');

/** Restores through the API, waits for the end and returns the final status. */
export async function restoreFile(app, admin, file) {
  const res = await postRestore(admin, file);
  if (res.status !== 202) throw new Error(`restore: ${res.status} ${JSON.stringify(res.body)}`);
  await app.locals.services.backupService.settled();
  return (await admin.get('/api/v1/admin/backup')).body.data.restore;
}

/** A backup file's lines, and back. */
export const unpack = (file) => gunzipSync(file).toString('utf8').trimEnd().split('\n');
export const pack = (lines) => gzipSync(lines.map((line) => `${line}\n`).join(''));

/** Changes the header (and keeps the rest). */
export function withHeader(file, changes) {
  const [header, ...records] = unpack(file);
  return pack([JSON.stringify({ ...JSON.parse(header), ...changes }), ...records]);
}

/** Every record of every backed-up table with its exact types, by table and id. */
export async function dump({ db = mongoose.connection.db, admins = true } = {}) {
  const out = {};
  for (const { name } of TABLES) {
    const filter = name === USERS && !admins ? { role: 'customer' } : {};
    const records = await db.collection(name).find(filter, EXACT_TYPES).sort({ _id: 1 }).toArray();
    out[name] = records.map((record) => EJSON.stringify(record, { relaxed: false }));
  }
  return out;
}

export async function indexesOf(db = mongoose.connection.db) {
  const out = {};
  for (const { name } of TABLES) {
    const indexes = await db.collection(name).listIndexes().toArray();
    out[name] = indexes.map((i) => JSON.stringify(i)).sort();
  }
  return out;
}

export async function tempCollections(db = mongoose.connection.db) {
  return (await db.listCollections({ name: /^restoretmp_/ }).toArray()).map(({ name }) => name);
}
