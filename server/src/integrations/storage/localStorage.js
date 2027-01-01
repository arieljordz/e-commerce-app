import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const PUBLIC_ID_PATTERN = /^local\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

/**
 * Development-only driver: saves files under `directory` and serves them at
 * /uploads. Render's disk is wiped on every deploy, so production refuses it
 * (see createStorage).
 */
export function createLocalStorage({ directory }) {
  return {
    provider: 'local',

    async upload(buffer, { extension }) {
      await mkdir(directory, { recursive: true });
      const fileName = `${randomUUID()}.${extension}`;
      await writeFile(path.join(directory, fileName), buffer, { flag: 'wx' });
      return { publicId: `local/${fileName}`, url: `/uploads/${fileName}` };
    },

    async exists({ publicId }) {
      if (!PUBLIC_ID_PATTERN.test(publicId)) return null;
      return existsSync(path.join(directory, publicId.slice('local/'.length)));
    },

    async remove(publicId) {
      // The pattern check keeps a stored value from ever addressing another path.
      if (!PUBLIC_ID_PATTERN.test(publicId)) return;
      try {
        await unlink(path.join(directory, publicId.slice('local/'.length)));
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
    },
  };
}
