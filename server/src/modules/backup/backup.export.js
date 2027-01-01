import { APP_ID, EJSON, FORMAT_VERSION, TABLES, USERS } from './backup.format.js';

// Keeps int, long and double apart, so a record is written back exactly as it was.
export const EXACT_TYPES = Object.freeze({
  promoteValues: false,
  promoteLongs: false,
  promoteBuffers: false,
  bsonRegExp: true,
});
const CHUNK_BYTES = 64 * 1024;

/** Records of a table that go into a backup. Admin accounts only for the server command. */
export const backupFilter = (name, includeAdmins) =>
  name === USERS && !includeAdmins ? { role: 'customer' } : {};

/**
 * Opens a backup of one moment in time (a MongoDB snapshot session). Returns its header and
 * `lines()`, which reads the records one by one; call `close()` when done.
 * MongoDB keeps a snapshot for about 5 minutes: a slower download fails, it never mixes states.
 */
export async function openBackup({ client, db, includeAdmins = false }) {
  const session = client.startSession({ snapshot: true });
  try {
    const counts = {};
    for (const { name } of TABLES) {
      const filter = backupFilter(name, includeAdmins);
      counts[name] = await db.collection(name).countDocuments(filter, { session });
    }
    const admins = await db
      .collection(USERS)
      .find({ role: 'admin' }, { projection: { _id: 1 }, session })
      .toArray();
    const header = {
      app: APP_ID,
      formatVersion: FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      includesAdmins: includeAdmins,
      // Lets a restore tell "belongs to an admin" from "belongs to nobody".
      adminIds: admins.map((admin) => admin._id.toHexString()),
      counts,
    };
    return {
      header,
      async *lines() {
        yield JSON.stringify(header);
        for (const { name } of TABLES) {
          const cursor = db
            .collection(name)
            .find(backupFilter(name, includeAdmins), { session, sort: { _id: 1 }, ...EXACT_TYPES });
          for await (const record of cursor) {
            yield EJSON.stringify([name, record], { relaxed: false });
          }
        }
      },
      close: () => session.endSession(),
    };
  } catch (err) {
    await session.endSession();
    throw err;
  }
}

/** Joins lines into larger buffers, for gzip. */
export async function* toChunks(lines) {
  let parts = [];
  let size = 0;
  for await (const line of lines) {
    parts.push(line, '\n');
    size += line.length + 1;
    if (size >= CHUNK_BYTES) {
      yield Buffer.from(parts.join(''));
      parts = [];
      size = 0;
    }
  }
  if (size) yield Buffer.from(parts.join(''));
}
