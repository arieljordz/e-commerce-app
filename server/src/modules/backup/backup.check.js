import { z } from 'zod';
import {
  APP_ID,
  badFile,
  damaged,
  EJSON,
  FORMAT_VERSION,
  notABackup,
  TABLES,
  UPGRADES,
  USERS,
} from './backup.format.js';

const tablesByName = new Map(TABLES.map((table) => [table.name, table]));

const headerSchema = z.object({
  app: z.literal(APP_ID),
  formatVersion: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  includesAdmins: z.boolean(),
  adminIds: z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(10_000),
  counts: z.record(z.string(), z.number().int().min(0)),
});

function parseHeader(line, currentVersion) {
  let raw;
  try {
    raw = JSON.parse(line);
  } catch {
    throw notABackup();
  }
  if (!raw || typeof raw !== 'object' || typeof raw.app !== 'string') throw notABackup();
  if (raw.app !== APP_ID) {
    throw badFile('BACKUP_OTHER_APP', 'This backup was made by another app.');
  }
  if (Number.isInteger(raw.formatVersion) && raw.formatVersion > currentVersion) {
    throw badFile(
      'BACKUP_TOO_NEW',
      'This backup was made by a newer version of the store. Update the store first.',
    );
  }
  const header = headerSchema.safeParse(raw);
  if (!header.success) throw damaged('Its first line is not valid.');
  return header.data;
}

/** The record with numbers as plain JavaScript numbers, as Mongoose expects them. */
function toPlain(value) {
  if (Array.isArray(value)) return value.map(toPlain);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  if (value._bsontype === 'Int32' || value._bsontype === 'Double') return value.valueOf();
  if (value._bsontype === 'Long') {
    const number = value.toNumber();
    return Number.isSafeInteger(number) ? number : value;
  }
  if (value._bsontype) return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === '__proto__') throw damaged('It contains an invalid field name.');
    out[key] = toPlain(item);
  }
  return out;
}

/** Path of the first value that the model does not know or had to convert, or null. */
function findMismatch(raw, cast, path = '') {
  if (raw === null) return cast == null ? null : path;
  if (Array.isArray(raw)) {
    if (!Array.isArray(cast) || cast.length !== raw.length) return path;
    for (let i = 0; i < raw.length; i += 1) {
      const found = findMismatch(raw[i], cast[i], `${path}.${i}`);
      if (found) return found;
    }
    return null;
  }
  if (raw instanceof Date) {
    return cast instanceof Date && raw.getTime() === cast.getTime() ? null : path;
  }
  if (typeof raw !== 'object') return Object.is(raw, cast) ? null : path;
  if (!cast || typeof cast !== 'object') return path;
  if (raw._bsontype) {
    const same =
      cast._bsontype === raw._bsontype &&
      EJSON.stringify({ raw }) === EJSON.stringify({ raw: cast });
    return same ? null : path;
  }
  for (const key of Object.keys(raw)) {
    const here = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(cast, key)) return here;
    const found = findMismatch(raw[key], cast[key], here);
    if (found) return found;
  }
  return null;
}

const valueAt = (record, path) => path.split('.').reduce((value, key) => value?.[key], record);
const keyOf = (value) => (value?._bsontype === 'ObjectId' ? value.toHexString() : value);

/** Unique rules of a table, taken from the model's own unique indexes. */
function uniqueRules(model) {
  return model.schema
    .indexes()
    .filter(([, options]) => options.unique)
    .map(([fields, { partialFilterExpression = {} }]) => ({
      fields: Object.keys(fields),
      applies: (record) =>
        Object.entries(partialFilterExpression).every(([path, rule]) =>
          rule?.$exists ? valueAt(record, path) !== undefined : valueAt(record, path) === rule,
        ),
      seen: new Set(),
    }));
}

/**
 * Reads a whole backup and checks every record: known table, model rules, exact types, no
 * duplicates, no broken links, and as many records as the header says. Throws a clear ApiError
 * for the first problem.
 *
 * onRecord(tableName, record) gets each record to restore. Left out are admin accounts (unless
 * `restoreAdmins`) and customers who are admins now: a restore never changes a current admin.
 */
export async function checkBackup(
  lines,
  {
    currentAdmins = [],
    restoreAdmins = false,
    onHeader,
    onRecord,
    formatVersion = FORMAT_VERSION,
    upgrades = UPGRADES,
  } = {},
) {
  const adminIdsNow = new Set(currentAdmins.map((admin) => String(admin._id)));
  const adminEmailsNow = new Set(currentAdmins.map((admin) => admin.email));
  const ids = new Map(TABLES.map(({ name }) => [name, new Set()]));
  const unique = new Map(TABLES.map(({ name, model }) => [name, uniqueRules(model)]));
  const counts = Object.fromEntries(TABLES.map(({ name }) => [name, 0]));
  // Links to records that have not been read yet; looked up again at the end.
  const openLinks = [];
  let header;
  let adminIds;
  let lineNumber = 0;

  for await (const line of lines) {
    lineNumber += 1;
    if (!header) {
      header = parseHeader(line, formatVersion);
      adminIds = new Set([...header.adminIds, ...adminIdsNow]);
      Object.keys(header.counts).forEach(requireTable);
      await onHeader?.(header);
      continue;
    }

    let parsed;
    try {
      parsed = EJSON.parse(line, { relaxed: false });
    } catch {
      throw damaged(`Line ${lineNumber} cannot be read.`);
    }
    if (!Array.isArray(parsed) || parsed.length !== 2 || !isRecord(parsed[1])) {
      throw damaged(`Line ${lineNumber} is not a record.`);
    }
    const [name, original] = parsed;
    const table = requireTable(name);
    counts[name] += 1;

    let record = original;
    for (let version = header.formatVersion; version < formatVersion && record; version += 1) {
      if (upgrades[version]) record = upgrades[version](name, record);
    }
    if (!record) continue;

    const where = `${table.label}, line ${lineNumber}`;
    const plain = toPlain(record);
    if (plain._id == null) throw invalid(where, '_id');
    const document = new table.model(plain);
    try {
      await document.validate();
    } catch (err) {
      throw invalid(where, Object.keys(err.errors ?? {})[0]);
    }
    const cast = document.toObject({ minimize: false });
    const mismatch = findMismatch(plain, cast);
    if (mismatch) throw invalid(where, mismatch);
    if (header.formatVersion < formatVersion) {
      for (const key of Object.keys(cast)) {
        if (!Object.hasOwn(record, key)) record[key] = cast[key];
      }
    }

    const id = String(keyOf(plain._id));
    if (ids.get(name).has(id)) throw duplicate(where);
    ids.get(name).add(id);
    for (const rule of unique.get(name)) {
      if (!rule.applies(plain)) continue;
      const key = JSON.stringify(rule.fields.map((path) => keyOf(valueAt(plain, path)) ?? null));
      if (rule.seen.has(key)) throw duplicate(where);
      rule.seen.add(key);
    }

    for (const [path, target] of table.refs) {
      for (const value of [plain[path]].flat()) {
        if (value == null) continue;
        const link = keyOf(value);
        const found = ids.get(target).has(link) || (target === USERS && adminIds.has(link));
        if (!found) openLinks.push([where, path, target, link]);
      }
    }

    if (name === USERS) {
      if (plain.role === 'admin' && !header.includesAdmins) throw invalid(where, 'role');
      if (adminIdsNow.has(id) || (plain.role === 'admin' && !restoreAdmins)) continue;
      if (adminEmailsNow.has(plain.email)) {
        throw badFile(
          'BACKUP_ADMIN_CONFLICT',
          `${where}: this customer has the same email address as a current admin.`,
        );
      }
    }
    await onRecord?.(name, record);
  }

  if (!header) throw badFile('BACKUP_EMPTY', 'The backup file is empty.');
  for (const [where, path, target, link] of openLinks) {
    if (ids.get(target).has(link)) continue;
    throw badFile(
      'BACKUP_BROKEN_LINK',
      `${where}: "${path}" points to a record that is not in the file (${tablesByName.get(target).label}).`,
    );
  }
  for (const { name, label } of TABLES) {
    if (counts[name] !== (header.counts[name] ?? 0)) {
      throw damaged(`The number of records does not match: ${label}.`);
    }
  }
  return { header, counts };
}

const isRecord = (value) =>
  Boolean(value) &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  !(value instanceof Date) &&
  !value._bsontype;

function requireTable(name) {
  const table = tablesByName.get(name);
  if (!table) {
    throw badFile('BACKUP_UNKNOWN_TABLE', 'The backup contains a table this store does not know.');
  }
  return table;
}

const invalid = (where, field) =>
  badFile('BACKUP_INVALID_RECORD', `${where}: the field "${field ?? 'unknown'}" is not valid.`);
const duplicate = (where) =>
  badFile('BACKUP_DUPLICATE', `${where}: the same record is in the file twice.`);
