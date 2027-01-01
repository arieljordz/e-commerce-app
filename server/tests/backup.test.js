import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { customerAgent, PNG_BYTES } from './catalogFixtures.js';
import { advance, payOnline, placeOrder, shopper, storeSetup } from './orderFixtures.js';
import {
  checkFile,
  CHECK,
  DOWNLOAD,
  downloadBackup,
  dump,
  indexesOf,
  pack,
  PASSWORD,
  postRestore,
  RESTORE,
  restoreFile,
  tempCollections,
  unpack,
  withHeader,
} from './backupFixtures.js';
import { models } from '../src/database/models.js';
import {
  EJSON,
  NOT_BACKED_UP,
  TABLES,
  UPLOAD_LIMITS,
} from '../src/modules/backup/backup.format.js';
import {
  finishInterruptedRestore,
  newRestoreId,
  restoreBackup,
} from '../src/modules/backup/backup.restore.js';
import { createRestoreLock } from '../src/modules/backup/restoreLock.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';
import { Order } from '../src/modules/orders/order.model.js';
import { Payment } from '../src/modules/payments/payment.model.js';
import { Product } from '../src/modules/products/product.model.js';
import { ProductVariant } from '../src/modules/products/productVariant.model.js';
import { User } from '../src/modules/users/user.model.js';
import { Voucher } from '../src/modules/vouchers/voucher.model.js';

useTestDatabase();
// A restore builds 17 collections with their indexes, which is slow on a busy machine.
vi.setConfig({ testTimeout: 90_000 });

const { BSON } = mongoose.mongo;
const db = () => mongoose.connection.db;
const signIn = (app, email, password = PASSWORD) =>
  request.agent(app).post('/api/v1/auth/login').send({ email, password });
const emailOf = async (agent) => (await agent.get('/api/v1/auth/me')).body.data.user.email;

let directory;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'backup-test-'));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});
async function saved(file) {
  const filePath = path.join(directory, randomUUID());
  await writeFile(filePath, file);
  return filePath;
}

/** A store with a bit of everything: paid, delivered and reviewed orders, a voucher, a cart. */
async function busyStore(options = {}) {
  const store = await storeSetup({ online: true, stock: 20, ...options });
  const { app, admin, variant, product } = store;
  await admin
    .post('/api/v1/admin/vouchers')
    .send({ code: 'SAVE10', type: 'percentage', percentBasisPoints: 1000, isActive: true });
  const customer = await shopper(app, { variantId: variant.id, quantity: 2 });
  const cod = (await placeOrder(customer, { voucherCode: 'SAVE10' })).body.data.order;
  await advance(admin, cod.orderNumber, [
    'processing',
    'packed',
    'shipped',
    { to: 'delivered', collectedAmountCentavos: cod.totalCentavos },
  ]);
  await customer
    .post(`/api/v1/products/${product.id}/reviews`)
    .send({ orderNumber: cod.orderNumber, rating: 5, title: 'Ayos! 👍', body: 'Ang ganda — ñ' });
  await customer.post('/api/v1/cart/items').send({ variantId: variant.id, quantity: 1 });
  await customer.put(`/api/v1/wishlist/${product.id}`);
  return { ...store, customer, cod };
}

describe('what a backup holds', () => {
  it('sorts every model into backed up or left out', () => {
    const known = [...TABLES.map((table) => table.name), ...NOT_BACKED_UP];
    expect(
      models.map((model) => model.collection.collectionName).filter((n) => !known.includes(n)),
    ).toEqual([]);
  });

  it('has a header and [table, record] lines, without admins or sessions', async () => {
    const { admin, customer } = await busyStore();
    const [header, ...records] = unpack(await downloadBackup(admin)).map((l) => JSON.parse(l));
    expect(header).toMatchObject({
      app: 'ecommerce-store',
      formatVersion: 1,
      includesAdmins: false,
      counts: { users: 1, orders: 1 },
    });
    expect(Date.parse(header.createdAt)).toBeGreaterThan(Date.now() - 60_000);
    const users = records.filter(([name]) => name === 'users').map(([, user]) => user);
    expect(users.map((user) => user.email)).toEqual([await emailOf(customer)]);
    expect(records.some(([name]) => NOT_BACKED_UP.includes(name))).toBe(false);
    expect(await AuditLog.countDocuments({ action: 'backup.downloaded' })).toBe(1);
  });

  it('breaks the download off when reading fails half-way', async () => {
    const { admin } = await busyStore();
    const { find } = mongoose.mongo.Collection.prototype;
    vi.spyOn(mongoose.mongo.Collection.prototype, 'find').mockImplementation(function (...args) {
      if (this.collectionName === 'orders') throw new Error('connection lost');
      return find.apply(this, args);
    });
    await expect(downloadBackup(admin)).rejects.toThrow();
    expect(await AuditLog.countDocuments({ action: 'backup.downloaded' })).toBe(0);
  });
});

describe('restore', () => {
  it(
    'brings everything back exactly as it was, and customers can use the store',
    { timeout: 60_000 },
    async () => {
      const { app, admin, customer, cod, product, variant } = await busyStore();
      // Types that plain JSON would lose.
      await db()
        .collection('auditlogs')
        .insertOne({
          actorType: 'system',
          action: 'types',
          entityType: 'test',
          entityId: '1',
          createdAt: new Date('2026-02-03T04:05:06.789Z'),
          changes: {
            before: {
              double: new BSON.Double(5),
              long: BSON.Long.fromString('9007199254740993'),
              decimal: BSON.Decimal128.fromString('12345678901234567890.10'),
              binary: new BSON.Binary(Buffer.from([0, 255, 10, 13])),
              empty: {},
              nothing: null,
            },
          },
        });
      const email = await emailOf(customer);
      const file = await downloadBackup(admin);
      const before = await dump();
      const indexes = await indexesOf();
      // The entry about the download is written after the snapshot.
      before.auditlogs = before.auditlogs.filter((entry) => !entry.includes('backup.downloaded'));

      // Change, delete and add.
      await Product.updateOne({ _id: product.id }, { $set: { name: 'Changed' } });
      await ProductVariant.updateOne({ _id: variant.id }, { $set: { stockOnHand: 1 } });
      await Order.deleteMany({});
      await db().collection('reviews').drop();
      await db().collection('auditlogs').deleteMany({});
      const late = await customerAgent(app);
      const lateEmail = await emailOf(late);

      const checked = await checkFile(admin, file);
      expect(checked.status).toBe(200);
      expect(checked.body.data.wayBackProblem).toBeNull();
      const row = (name) => checked.body.data.tables.find((t) => t.name === name);
      expect(row('users')).toMatchObject({ label: 'Customers', now: 2, backup: 1 });
      expect(row('orders')).toMatchObject({ now: 0, backup: 1 });

      const status = await restoreFile(app, admin, file);
      expect(status).toMatchObject({ state: 'done', error: null });

      const after = await dump();
      const isRestoreEntry = (entry) => entry.includes('"backup.restored"');
      expect(after.auditlogs.filter(isRestoreEntry)).toHaveLength(1);
      after.auditlogs = after.auditlogs.filter((entry) => !isRestoreEntry(entry));
      expect(after).toEqual(before);
      expect(await indexesOf()).toEqual(indexes);
      expect(await tempCollections()).toEqual([]);

      // Customers were signed out, by access token and by refresh token; the admin was not.
      expect((await customer.get('/api/v1/orders')).status).toBe(401);
      expect((await customer.post('/api/v1/auth/refresh')).status).toBe(401);
      expect((await admin.get('/api/v1/admin/dashboard')).status).toBe(200);
      expect((await admin.post('/api/v1/auth/refresh')).status).toBe(204);
      expect((await signIn(app, lateEmail)).status).toBe(401);

      // And the store works: sign in, see the old order, place a new one.
      const again = request.agent(app);
      const login = await again.post('/api/v1/auth/login').send({ email, password: PASSWORD });
      expect(login.status).toBe(200);
      expect((await again.get(`/api/v1/orders/${cod.orderNumber}`)).status).toBe(200);
      again.addressId = (await again.get('/api/v1/me/addresses')).body.data[0].id;
      expect((await placeOrder(again)).status).toBe(201);
    },
  );

  it('never changes an admin account, also one that was a customer in the backup', async () => {
    const { app, admin, customer } = await busyStore();
    const promoted = await emailOf(customer);
    const file = await downloadBackup(admin);
    await User.updateOne({ email: promoted }, { $set: { role: 'admin' } });
    const changed = await admin
      .post('/api/v1/me/password')
      .send({ currentPassword: PASSWORD, newPassword: 'a brand new password' });
    expect(changed.status).toBe(204);
    const admins = () =>
      db().collection('users').find({ role: 'admin' }).sort({ _id: 1 }).toArray();
    const before = await admins();

    const res = await postRestore(admin, file, { password: 'a brand new password' });
    expect(res.status).toBe(202);
    await app.locals.services.backupService.settled();

    expect(await admins()).toEqual(before);
    const email = await emailOf(admin);
    expect((await signIn(app, email, 'a brand new password')).status).toBe(200);
    expect((await signIn(app, email)).status).toBe(401);
  });

  it('cancels unpaid online orders and names payments that are lost', async () => {
    const { app, admin, variant } = await storeSetup({ online: true, stock: 10 });
    const voucher = { code: 'ONCE1', type: 'fixed', amountCentavos: 1000, isActive: true };
    await admin.post('/api/v1/admin/vouchers').send(voucher);
    const buyer = await shopper(app, { variantId: variant.id, quantity: 3 });
    const placed = await placeOrder(buyer, {
      paymentMethod: 'online',
      paymentChannel: 'gcash',
      voucherCode: 'ONCE1',
    });
    const { orderNumber } = placed.body.data.order;
    const file = await downloadBackup(admin);
    expect((await payOnline(app, placed)).status).toBe(200);
    expect((await Order.findOne({ orderNumber }).lean()).status).toBe('placed');

    const { result } = await restoreFile(app, admin, file);
    expect(result).toMatchObject({
      cancelledOrders: [orderNumber],
      lostPayments: [orderNumber],
    });
    const order = await Order.findOne({ orderNumber });
    expect(order).toMatchObject({ status: 'cancelled', paymentStatus: 'expired' });
    await order.validate();
    expect((await ProductVariant.findById(variant.id).lean()).stockOnHand).toBe(10);
    expect((await Voucher.findOne({ code: 'ONCE1' }).lean()).usageCount).toBe(0);
    expect(await Payment.find().lean()).toMatchObject([{ status: 'expired', checkoutUrl: null }]);
    // Nothing is left for the expiry job.
    const { paymentsService } = app.locals.services;
    const future = new Date(Date.now() + 1e9);
    expect(await paymentsService.expireDueOrders({ now: future })).toEqual({
      checked: 0,
      expired: 0,
    });
  });

  it('lists products whose photo is no longer stored', async () => {
    const { app, admin, product, services } = await busyStore();
    const file = await downloadBackup(admin);
    services.storage.exists = async () => false;
    const { photos } = await restoreFile(app, admin, file);
    expect(photos).toMatchObject({ state: 'done', missingCount: 1 });
    expect(photos.missing).toEqual([{ productId: product.id, name: product.name }]);
  });

  it('restores an older backup: fills in missing fields and runs the updates', async () => {
    const { admin } = await busyStore();
    const [header, ...records] = unpack(await downloadBackup(admin));
    const old = records.map((line) => {
      const [name, record] = JSON.parse(line);
      if (name === 'productvariants') delete record.lowStockThreshold;
      if (name === 'products') {
        record.title = record.name; // pretend version 1 called it "title"
        delete record.name;
      }
      return JSON.stringify([name, record]);
    });
    const upgrades = {
      1: (name, record) => {
        if (name !== 'products') return record;
        const { title, ...rest } = record;
        return { ...rest, name: title };
      },
    };
    const before = await dump();
    await restoreBackup({
      db: db(),
      lock: createRestoreLock({ getDb: db }),
      filePath: await saved(pack([header, ...old])),
      limits: UPLOAD_LIMITS,
      graceMs: 0,
      auditEntry: { actorType: 'admin' },
      checkOptions: { formatVersion: 2, upgrades },
    });
    const sorted = (rows) => rows.map((row) => Object.entries(EJSON.parse(row)).sort());
    const after = await dump();
    expect(after.productvariants.map((r) => EJSON.parse(r).lowStockThreshold)).toEqual([5]);
    expect(sorted(after.products)).toEqual(sorted(before.products));
  });
});

describe('who may use it', () => {
  it('refuses visitors and customers on every endpoint', async () => {
    const { app, customer } = await busyStore();
    const before = await dump();
    for (const [agent, status] of [
      [request(app), 401],
      [customer, 403],
    ]) {
      expect((await agent.get('/api/v1/admin/backup')).status).toBe(status);
      expect((await agent.post(DOWNLOAD).send({ password: PASSWORD })).status).toBe(status);
      expect((await agent.post(CHECK)).status).toBe(status);
      expect((await agent.post(RESTORE)).status).toBe(status);
    }
    expect(await dump()).toEqual(before);
  });

  it('asks for the password, with the same number of wrong tries as signing in', async () => {
    const { admin } = await busyStore();
    const file = await downloadBackup(admin);
    const before = await dump();
    const wrong = { password: 'not the password' };
    const first = await admin.post(DOWNLOAD).send(wrong);
    expect(first.status).toBe(400);
    expect(first.body.error.code).toBe('INVALID_PASSWORD');
    expect((await admin.post(DOWNLOAD).send({})).status).toBe(400);
    // Downloading and restoring share one counter.
    for (let i = 0; i < 4; i += 1) {
      expect((await postRestore(admin, file, wrong)).body.error.code).toBe('INVALID_PASSWORD');
    }
    expect((await admin.post(DOWNLOAD).send({ password: PASSWORD })).status).toBe(429);
    expect((await postRestore(admin, file)).status).toBe(429);
    expect(await dump()).toEqual(before);
  });

  it('needs the word RESTORE and a file', async () => {
    const { admin } = await busyStore();
    const file = await downloadBackup(admin);
    expect((await postRestore(admin, file, { confirm: 'restore' })).status).toBe(400);
    expect((await admin.post(CHECK).field('x', '1')).status).toBe(400);
    const noFile = admin.post(RESTORE).field('password', PASSWORD).field('confirm', 'RESTORE');
    expect((await noFile).status).toBe(400);
  });
});

describe('files that cannot be restored', () => {
  const edit = (file, change) => {
    const [header, ...records] = unpack(file);
    const lines = records.map((line) => JSON.parse(line));
    const edited = change(lines) ?? lines;
    const counts = { ...JSON.parse(header).counts };
    for (const name of Object.keys(counts)) {
      counts[name] = edited.filter(([table]) => table === name).length;
    }
    return pack([
      JSON.stringify({ ...JSON.parse(header), counts }),
      ...edited.map((line) => JSON.stringify(line)),
    ]);
  };
  const first = (lines, name) => lines.find(([table]) => table === name)[1];

  const cases = {
    'an empty file': [() => Buffer.alloc(0), 'BACKUP_EMPTY'],
    'an empty zip': [() => pack([]), 'BACKUP_EMPTY'],
    'another kind of file': [() => PNG_BYTES, 'NOT_A_BACKUP'],
    'a cut-off file': [(f) => f.subarray(0, f.length - 20), 'BACKUP_DAMAGED'],
    'a file with a changed byte': [
      (f) => {
        const copy = Buffer.from(f);
        copy[Math.floor(copy.length / 2)] ^= 0xff;
        return copy;
      },
      'BACKUP_DAMAGED',
    ],
    'a file with its last records missing': [(f) => pack(unpack(f).slice(0, -3)), 'BACKUP_DAMAGED'],
    'a line that is not JSON': [(f) => pack([...unpack(f), '{oops']), 'BACKUP_DAMAGED'],
    'a file of another app': [(f) => withHeader(f, { app: 'other' }), 'BACKUP_OTHER_APP'],
    'a newer version': [(f) => withHeader(f, { formatVersion: 99 }), 'BACKUP_TOO_NEW'],
    'an unknown table': [
      (f) => pack([...unpack(f), '["sessions",{"_id":1}]']),
      'BACKUP_UNKNOWN_TABLE',
    ],
    'a duplicate record': [
      (f) => edit(f, (lines) => [...lines, lines.find(([t]) => t === 'orders')]),
      'BACKUP_DUPLICATE',
    ],
    'two customers with one email': [
      (f) =>
        edit(f, (lines) => [
          ...lines,
          ['users', { ...first(lines, 'users'), _id: { $oid: '0123456789abcdef01234567' } }],
        ]),
      'BACKUP_DUPLICATE',
    ],
    'a broken link': [
      (f) => edit(f, (lines) => lines.filter(([table]) => table !== 'products')),
      'BACKUP_BROKEN_LINK',
    ],
    'a field of the wrong type': [
      (f) =>
        edit(f, (lines) => {
          first(lines, 'orders').totalCentavos = '40000';
        }),
      'BACKUP_INVALID_RECORD',
    ],
    'an unknown field': [
      (f) =>
        edit(f, (lines) => {
          first(lines, 'orders').items[0].extra = true;
        }),
      'BACKUP_INVALID_RECORD',
    ],
    'totals that do not add up': [
      (f) =>
        edit(f, (lines) => {
          first(lines, 'orders').totalCentavos = { $numberInt: '1' };
        }),
      'BACKUP_INVALID_RECORD',
    ],
    'a smuggled admin': [
      (f) =>
        edit(f, (lines) => {
          first(lines, 'users').role = 'admin';
        }),
      'BACKUP_INVALID_RECORD',
    ],
  };

  it('are refused by the check with a clear message', async () => {
    const { admin } = await busyStore();
    const file = await downloadBackup(admin);
    const before = await dump();
    for (const [what, [make, code]] of Object.entries(cases)) {
      const { status, body } = await checkFile(admin, make(file));
      expect([what, status, body.error?.code]).toEqual([what, 422, code]);
    }
    expect(await dump()).toEqual(before);
  });

  it.each([
    'an empty file',
    'a cut-off file',
    'a duplicate record',
    'a broken link',
    'a file of another app',
    'a newer version',
  ])('are checked again by the restore, which changes nothing: %s', async (what) => {
    const { app, admin } = await busyStore();
    const file = await downloadBackup(admin);
    const before = await dump();
    const [make, code] = cases[what];
    const status = await restoreFile(app, admin, make(file));
    expect(status).toMatchObject({ state: 'failed', error: { code } });
    expect(await dump()).toEqual(before);
    expect(await tempCollections()).toEqual([]);
  });

  it('are refused when they are too large', async () => {
    const limits = { maxFileBytes: 1e6, maxUnzippedBytes: 2e6, maxLineBytes: 20_000 };
    const { admin } = await busyStore({ backup: { graceMs: 0, limits } });
    const file = await downloadBackup(admin);
    const [header] = unpack(file);
    const codeFor = async (bad) => (await checkFile(admin, bad)).body.error?.code;
    expect(await codeFor(pack([header, 'x'.repeat(30_000)]))).toBe('BACKUP_LINE_TOO_LONG');
    const many = Array.from({ length: 300 }, () => ' '.repeat(10_000));
    expect(await codeFor(pack([many.join('').slice(0, 10), ...many]))).toBe('NOT_A_BACKUP');
    const record = unpack(file)[1].padEnd(19_000);
    const bomb = [header, ...Array.from({ length: 200 }, (_, i) => withId(record, i))];
    expect(await codeFor(pack(bomb))).toBe('BACKUP_TOO_LARGE');
    const big = await checkFile(admin, Buffer.alloc(1_200_000));
    expect([big.status, big.body.error.code]).toEqual([413, 'BACKUP_TOO_LARGE']);
  });

  /** The same customer again with another id and email, so that only the size is wrong. */
  function withId(line, i) {
    const [name, record] = JSON.parse(line);
    record._id = { $oid: i.toString(16).padStart(24, '0') };
    record.email = `bomb${i}@example.com`;
    return JSON.stringify([name, record]).padEnd(19_000);
  }

  it('warns when a backup of today could not be restored', async () => {
    const { admin } = await busyStore();
    const file = await downloadBackup(admin);
    await db()
      .collection('products')
      .updateOne({}, { $set: { oldField: 1 } });
    const { body } = await checkFile(admin, file);
    expect(body.data.wayBackProblem).toContain('oldField');
  });
});

describe('a restore that is interrupted', () => {
  const options = (file, lock, hooks) => ({
    db: db(),
    lock,
    filePath: file,
    limits: UPLOAD_LIMITS,
    graceMs: 0,
    auditEntry: { actorType: 'admin' },
    hooks,
  });
  const stop = () => Object.assign(new Error('server stopped'), { stopServer: true });

  it('changes nothing when loading fails', async () => {
    const { app, admin, services } = await busyStore();
    const file = await downloadBackup(admin);
    await Product.updateOne({}, { $set: { name: 'After the backup' } });
    const before = await dump();
    services.backupService.hooks.beforeReady = () => {
      throw new Error('disk failure');
    };
    const status = await restoreFile(app, admin, file);
    expect(status).toMatchObject({ state: 'failed', error: { code: 'RESTORE_FAILED' } });
    expect(await dump()).toEqual(before);
    expect(await tempCollections()).toEqual([]);
    // The store is open again.
    expect((await customerAgent(app)).get).toBeTypeOf('function');
  });

  it('is finished at the next start when the server stopped during the swap', async () => {
    const { app, admin } = await busyStore();
    const file = await saved(await downloadBackup(admin));
    const expected = await dump();
    await Product.updateOne({}, { $set: { name: 'After the backup' } });
    await Order.deleteMany({});
    const lock = createRestoreLock({ getDb: db });
    const duringSwap = (name) => {
      if (name === 'categories') throw stop();
    };
    await expect(restoreBackup(options(file, lock, { duringSwap }))).rejects.toThrow('stopped');
    expect((await tempCollections()).length).toBe(TABLES.length - 3);

    // Changes stay refused until the swap is complete, however long that takes.
    const impatient = createRestoreLock({ getDb: db, staleMs: 0 });
    expect((await impatient.read({ fresh: true })).locked).toBe(true);
    expect((await admin.post('/api/v1/admin/categories').send({ name: 'X' })).status).toBe(423);

    const logger = { warn: vi.fn() };
    await new Promise((resolve) => setTimeout(resolve, 20));
    await finishInterruptedRestore({ db: db(), lock: impatient, logger });
    expect(logger.warn).toHaveBeenCalledOnce();
    const after = await dump();
    expect({ ...after, auditlogs: [] }).toEqual({ ...expected, auditlogs: [] });
    expect(await tempCollections()).toEqual([]);
    expect((await admin.post('/api/v1/admin/categories').send({ name: 'X' })).status).toBe(201);
    expect((await customerAgent(app)).get).toBeTypeOf('function');
  });

  it('is cleaned up at the next start when the server stopped while loading', async () => {
    const { admin } = await busyStore();
    await downloadBackup(admin);
    const before = await dump();
    const lock = createRestoreLock({ getDb: db });
    const restoreId = newRestoreId();
    await lock.acquire(restoreId);
    await db().collection(`restoretmp_${restoreId}_orders`).insertOne({ half: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const impatient = createRestoreLock({ getDb: db, staleMs: 0 });
    await finishInterruptedRestore({ db: db(), lock: impatient, logger: { warn() {} } });
    expect(await dump()).toEqual(before);
    expect(await tempCollections()).toEqual([]);
    expect(await lock.read({ fresh: true })).toMatchObject({ state: 'failed', locked: false });
  });

  it('is left alone while another server is still working on it', async () => {
    await busyStore();
    const lock = createRestoreLock({ getDb: db });
    const restoreId = newRestoreId();
    await lock.acquire(restoreId);
    await db().collection(`restoretmp_${restoreId}_orders`).insertOne({ half: true });
    const beat = setInterval(() => lock.update(restoreId, {}), 30);
    const other = createRestoreLock({ getDb: db });
    await finishInterruptedRestore({ db: db(), lock: other, logger: { warn() {} }, pollMs: 50 });
    clearInterval(beat);
    expect(await tempCollections()).toEqual([`restoretmp_${restoreId}_orders`]);
    expect(await other.isLocked()).toBe(true);
    await db().dropCollection(`restoretmp_${restoreId}_orders`);
  });
});

describe('while a restore runs', () => {
  it('refuses every other change, but reading and the admin session go on', async () => {
    const { app, admin, customer, variant, services } = await busyStore();
    const file = await downloadBackup(admin);
    let proceed;
    const paused = new Promise((resolve) => {
      services.backupService.hooks.beforeReady = () => {
        resolve();
        return new Promise((done) => {
          proceed = done;
        });
      };
    });
    expect((await postRestore(admin, file)).status).toBe(202);
    await paused;

    const line = { variantId: variant.id, quantity: 1 };
    const refused = await customer.post('/api/v1/cart/items').send(line);
    expect(refused.status).toBe(423);
    expect(refused.body.error).toMatchObject({
      code: 'RESTORE_IN_PROGRESS',
      message: 'A backup is being restored. Try again in a minute.',
    });
    const webhook = request(app).post('/api/v1/payments/webhooks/sandbox').send('{}');
    expect((await webhook).status).toBe(423);
    expect((await signIn(app, 'someone@example.com')).status).toBe(423);
    expect((await admin.patch('/api/v1/admin/store-settings').send({})).status).toBe(423);
    expect((await postRestore(admin, file)).status).toBe(423);
    expect((await admin.post(DOWNLOAD).send({ password: PASSWORD })).status).toBe(423);
    expect((await customer.post('/api/v1/auth/refresh')).status).toBe(423);
    const job = vi.fn();
    await services.restoreLock.runUnlessLocked(job);
    expect(job).not.toHaveBeenCalled();
    // Another server sees the same lock.
    expect(await createRestoreLock({ getDb: db }).isLocked()).toBe(true);

    expect((await customer.get('/api/v1/cart')).status).toBe(200);
    expect((await admin.post('/api/v1/auth/refresh')).status).toBe(204);
    const { restore } = (await admin.get('/api/v1/admin/backup')).body.data;
    expect(restore).toMatchObject({ state: 'running', phase: 'finishing' });
    expect(restore.loaded).toBe(restore.total);

    const version = (res) => Number(res.headers['x-data-version']);
    const oldVersion = version(await request(app).get('/api/v1/store/version'));
    proceed();
    await services.backupService.settled();
    expect(version(await request(app).get('/api/v1/store/version'))).toBeGreaterThan(oldVersion);
    await services.restoreLock.runUnlessLocked(job);
    expect(job).toHaveBeenCalledOnce();
  });

  it('waits for changes that had already begun', async () => {
    const { admin, services, app } = await busyStore();
    const file = await downloadBackup(admin);
    const end = services.restoreLock.beginWrite();
    expect((await postRestore(admin, file)).status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await tempCollections()).toEqual([]);
    end();
    await app.locals.services.backupService.settled();
    expect((await services.backupService.getStatus()).state).toBe('done');
  });
});
