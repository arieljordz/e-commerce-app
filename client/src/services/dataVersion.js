// After a backup is restored, everything a device has loaded is out of date. The API sends the
// time of the last restore with every answer; when it moves forward, the page reloads.

const KEY = 'data-version';
/** The API lets browsers keep some public answers this long. */
const HTTP_CACHE_MS = 60_000;

let paused = false;
let reload = () => window.location.reload();

function load() {
  try {
    return JSON.parse(window.sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function save(value) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Called with the X-Data-Version header of each answer. */
export function noteDataVersion(header) {
  const version = Number(header);
  if (!header || !Number.isSafeInteger(version)) return;
  const known = load();
  // Only forward: an answer from the browser's cache may still carry the old version.
  if (known && version <= known.version) return;
  // Saved first, and only reloading when that worked, so a page can never reload in a loop.
  const saved = save({ version, reloadedAt: known ? Date.now() : 0 });
  if (known && saved && !paused) reload();
}

/** The admin who runs the restore sees its result first, and reloads from there. */
export function pauseDataReload(value) {
  paused = value;
}

/** Right after a restore, answers kept by the browser are old too. */
export function mustSkipHttpCache() {
  const known = load();
  return Boolean(known?.reloadedAt) && Date.now() - known.reloadedAt < HTTP_CACHE_MS;
}

/** For tests. */
export function setReload(fn) {
  reload = fn;
}
