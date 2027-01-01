// Saves a backup of the whole store, including the admin logins, in server/backups (gitignored).
//
//   npm run backup -w server
//
// It only reads the database in MONGODB_URI. Keep the file safe: it holds personal data and
// password hashes. Restore it with `npm run restore -w server -- <file> <new database>`.
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { APP_ID } from '../src/modules/backup/backup.format.js';
import { openBackup, toChunks } from '../src/modules/backup/backup.export.js';
import { createRestoreLock } from '../src/modules/backup/restoreLock.js';

const pad = (number) => String(number).padStart(2, '0');

function localStamp(date) {
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  return `${day}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

async function main() {
  // BACKUP_DIR is for tests and for saving to another disk.
  const directory = process.env.BACKUP_DIR || path.resolve(import.meta.dirname, '../backups');
  const file = path.join(directory, `${APP_ID}-${localStamp(new Date())}.jsonl.gz`);
  const partial = `${file}.partial`;

  const { mongodbUri } = loadEnv();
  const connection = await mongoose
    .createConnection(mongodbUri, { serverSelectionTimeoutMS: 10_000 })
    .asPromise();
  try {
    const { db } = connection;
    await createRestoreLock({ getDb: () => db }).assertUnlocked();
    await mkdir(directory, { recursive: true });
    const backup = await openBackup({ client: connection.getClient(), db, includeAdmins: true });
    try {
      await pipeline(
        Readable.from(toChunks(backup.lines())),
        createGzip(),
        createWriteStream(partial, { mode: 0o600 }),
      );
      // Only a complete backup gets the real name.
      await rename(partial, file);
    } catch (err) {
      await rm(partial, { force: true });
      throw err;
    } finally {
      await backup.close();
    }
    const records = Object.values(backup.header.counts).reduce((a, b) => a + b, 0);
    console.log(`Saved ${records} records of database "${db.databaseName}" to ${file}`);
  } finally {
    await connection.close();
  }
}

main().catch((err) => {
  console.error(`Backup failed: ${err.message}`);
  process.exit(1);
});
