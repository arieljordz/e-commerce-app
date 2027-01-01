import { apiRequest } from './apiClient.js';

// Backup and restore. Every route is admin-only on the server.

const data = async (promise) => (await promise).data;

export const getBackupInfo = () => data(apiRequest('/admin/backup'));

const pad = (number) => String(number).padStart(2, '0');

/** ecommerce-store-YYYY-MM-DD-HHmm.jsonl.gz, in this device's time. */
export function backupFileName(date = new Date()) {
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  return `ecommerce-store-${day}-${pad(date.getHours())}${pad(date.getMinutes())}.jsonl.gz`;
}

/** Downloads a backup and saves it. A download that breaks off saves nothing. */
export async function downloadBackup(password) {
  const fileName = backupFileName();
  const file = await data(
    apiRequest('/admin/backup/download', { method: 'POST', body: { password }, as: 'blob' }),
  );
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Later, because some browsers start saving only after this function has ended.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return fileName;
}

export function checkBackup(file) {
  const body = new FormData();
  body.append('file', file);
  return data(apiRequest('/admin/backup/check', { method: 'POST', body }));
}

export function startRestore({ file, password, confirm }) {
  const body = new FormData();
  // Before the file: the server checks the password before it accepts the upload.
  body.append('password', password);
  body.append('confirm', confirm);
  body.append('file', file);
  return data(apiRequest('/admin/backup/restore', { method: 'POST', body }));
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Follows a restore until it ends, and calls onProgress on the way. A lost connection or a
 * server restart does not stop it: the restore goes on without this page.
 */
export async function followRestore(restoreId, onProgress, { everyMs = 1000 } = {}) {
  for (;;) {
    let restore;
    try {
      ({ restore } = await getBackupInfo());
    } catch (err) {
      if (err.status === 401 || err.status === 403) throw err;
      onProgress({ state: 'running', phase: 'unreachable' });
    }
    if (restore && restore.restoreId !== restoreId) {
      throw new Error('Another restore was started. Reload the page to see its result.');
    }
    if (restore && restore.state !== 'running') return restore;
    if (restore) onProgress(restore);
    await wait(everyMs);
  }
}
