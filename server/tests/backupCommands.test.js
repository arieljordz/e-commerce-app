import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import { afterAll, beforeAll, expect, inject, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { shopper, placeOrder, storeSetup } from './orderFixtures.js';
import { ALLOWED_ORIGIN } from './helpers.js';
import { dump, indexesOf } from './backupFixtures.js';

useTestDatabase();

const SCRIPTS = path.resolve(import.meta.dirname, '../scripts');
let directory;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'backup-commands-'));
});
afterAll(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));

/** Runs a command on the in-memory database only: server/.env is not read this way. */
function run(script, ...args) {
  const uri = new URL(inject('mongoUri'));
  uri.pathname = `/${mongoose.connection.name}`;
  return promisify(execFile)(process.execPath, [path.join(SCRIPTS, script), ...args], {
    cwd: directory,
    env: {
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
      NODE_ENV: 'test',
      CLIENT_ORIGIN: ALLOWED_ORIGIN,
      MONGODB_URI: uri.href,
      ACCESS_TOKEN_SECRET: 'x'.repeat(40),
      IP_HASH_SECRET: 'y'.repeat(40),
      BACKUP_DIR: path.join(directory, 'backups'),
    },
  });
}

it(
  'saves everything with the admin login and restores it into an empty database only',
  { timeout: 180_000 },
  async () => {
    const { app, variant } = await storeSetup();
    await placeOrder(await shopper(app, { variantId: variant.id }));
    const before = await dump();
    expect(before.users.some((user) => user.includes('"admin"'))).toBe(true);

    await run('backup.js');
    const files = await readdir(path.join(directory, 'backups'));
    expect(files).toEqual([
      expect.stringMatching(/^ecommerce-store-\d{4}-\d\d-\d\d-\d{4}\.jsonl\.gz$/),
    ]);
    const file = path.join('backups', files[0]);

    const name = `restored_${randomUUID().slice(0, 8)}`;
    const { stdout } = await run('restore.js', file, name);
    expect(stdout).toContain(`into "${name}"`);
    const restored = mongoose.connection.useDb(name).db;
    const after = await dump({ db: restored });
    after.auditlogs = after.auditlogs.filter((entry) => !entry.includes('"backup.restored"'));
    expect(after).toEqual(before);
    expect(await indexesOf(restored)).toEqual(await indexesOf());

    // Neither the database in use nor the one just restored is empty.
    for (const target of [mongoose.connection.name, name]) {
      const refused = run('restore.js', file, target);
      await expect(refused).rejects.toMatchObject({
        stderr: expect.stringMatching(/is not empty/),
      });
    }
    expect(await dump()).toEqual(before);
    await restored.dropDatabase();
  },
);
