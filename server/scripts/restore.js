// Restores a backup into a NEW, empty database, for recovery after losing everything.
//
//   npm run restore -w server -- <file> <new database>
//
// <new database> is a name on the cluster in MONGODB_URI, e.g. store-recovered. The command
// refuses a database that has anything in it. Afterwards, put the new name in MONGODB_URI.
import path from 'node:path';
import { access } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { COMMAND_LIMITS, USERS } from '../src/modules/backup/backup.format.js';
import { restoreBackup } from '../src/modules/backup/backup.restore.js';
import { createRestoreLock } from '../src/modules/backup/restoreLock.js';

async function main() {
  const { positionals } = parseArgs({ allowPositionals: true });
  const [file, database] = positionals;
  if (positionals.length !== 2) {
    throw new Error('Usage: npm run restore -w server -- <file> <new database>');
  }
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(database)) {
    throw new Error('The database name may have letters, numbers, - and _ (63 at most).');
  }
  // npm runs this in server/, but people type paths from where they are.
  const filePath = path.resolve(process.env.INIT_CWD ?? process.cwd(), file);
  await access(filePath).catch(() => {
    throw new Error(`File not found: ${filePath}`);
  });

  const { mongodbUri } = loadEnv();
  const connection = await mongoose
    .createConnection(mongodbUri, { dbName: database, serverSelectionTimeoutMS: 10_000 })
    .asPromise();
  try {
    const { db } = connection;
    const existing = await db.listCollections({}, { nameOnly: true }).toArray();
    if (existing.length) {
      throw new Error(
        `Database "${database}" is not empty. Choose a new name; nothing was changed.`,
      );
    }
    const result = await restoreBackup({
      db,
      lock: createRestoreLock({ getDb: () => db }),
      filePath,
      limits: COMMAND_LIMITS,
      restoreAdmins: true,
      graceMs: 0,
      auditEntry: { actorType: 'cli' },
    });
    const records = Object.values(result.counts).reduce((a, b) => a + b, 0);
    console.log(
      `Restored ${records} records from the backup of ${result.backupCreatedAt} into "${database}".`,
    );
    if (result.cancelledOrderCount) {
      console.log(`Cancelled ${result.cancelledOrderCount} unpaid online order(s).`);
    }
    if (!(await db.collection(USERS).countDocuments({ role: 'admin' }))) {
      console.log('The backup has no admin accounts: run "npm run admin:create -w server" next.');
    }
    console.log('To use it, change the database name in MONGODB_URI and restart the server.');
  } finally {
    await connection.close();
  }
}

main().catch((err) => {
  console.error(`Restore failed: ${err.message}`);
  process.exit(1);
});
