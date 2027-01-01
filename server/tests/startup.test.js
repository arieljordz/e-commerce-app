import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import mongoose from 'mongoose';
import { expect, inject, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { ALLOWED_ORIGIN } from './helpers.js';
import { tempCollections } from './backupFixtures.js';

useTestDatabase();

const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

it('finishes an interrupted swap before it answers requests', { timeout: 120_000 }, async () => {
  const { db } = mongoose.connection;
  const category = {
    name: 'From the backup',
    slug: 'from-the-backup',
    isActive: true,
    parentId: null,
  };
  await db.collection('categories').insertOne({ ...category, name: 'Old', slug: 'old' });
  // As a server leaves it that stopped after the "ready" mark.
  await db.collection('restoretmp_abc_categories').insertOne(category);
  await db.collection('maintenance').insertOne({
    _id: 'restore',
    state: 'running',
    restoreId: 'abc',
    ready: true,
    heartbeatAt: new Date(Date.now() - 3_600_000),
  });

  const port = await freePort();
  const uri = new URL(inject('mongoUri'));
  uri.pathname = `/${mongoose.connection.name}`;
  // Only these variables: server/.env is not read this way.
  const server = spawn(process.execPath, [path.resolve(import.meta.dirname, '../src/server.js')], {
    env: {
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
      NODE_ENV: 'test',
      PORT: String(port),
      CLIENT_ORIGIN: ALLOWED_ORIGIN,
      MONGODB_URI: uri.href,
      ACCESS_TOKEN_SECRET: 'x'.repeat(40),
      IP_HASH_SECRET: 'y'.repeat(40),
    },
  });
  try {
    let response;
    for (let i = 0; i < 400 && !response; i += 1) {
      await sleep(200);
      response = await fetch(`http://localhost:${port}/api/v1/categories`).catch(() => undefined);
    }
    expect((await response.json()).data.map((c) => c.slug)).toEqual(['from-the-backup']);
    expect(await tempCollections()).toEqual([]);
    const state = await db.collection('maintenance').findOne({ _id: 'restore' });
    expect(state).toMatchObject({ state: 'done', ready: false });
  } finally {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await stopped;
  }
});
