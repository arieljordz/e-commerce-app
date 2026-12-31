import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const WORKER = 'sw.js';

function fill(source, placeholder, value) {
  if (!source.includes(placeholder)) throw new Error(`${WORKER} has no ${placeholder}`);
  return source.replace(placeholder, () => JSON.stringify(value));
}

/** Writes the file list and version of the build in `dir` into its service worker. */
export function fillServiceWorker(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => file !== WORKER && !file.endsWith('.map'))
    .sort();

  const workerFile = path.join(dir, WORKER);
  const source = readFileSync(workerFile, 'utf8');
  const hash = createHash('sha256').update(source);
  for (const file of files) hash.update(`\0${file}\0`).update(readFileSync(path.join(dir, file)));

  const withVersion = fill(source, "'__VERSION__'", hash.digest('hex').slice(0, 12));
  const paths = files.map((file) => `/${file}`);
  writeFileSync(workerFile, fill(withVersion, "['__PRECACHE__']", paths));
}

/** Vite plugin: runs once the build, including the files of public/, is on disk. */
export function serviceWorkerPrecache() {
  return {
    name: 'service-worker-precache',
    apply: 'build',
    writeBundle: ({ dir }) => fillServiceWorker(dir),
  };
}
