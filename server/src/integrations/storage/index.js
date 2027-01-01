import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalStorage } from './localStorage.js';
import { createCloudinaryStorage } from './cloudinaryStorage.js';

// server/uploads — gitignored, served at /uploads in development only.
export const LOCAL_UPLOAD_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../uploads',
);

/**
 * Storage adapter: { provider, upload(buffer, { mimeType, extension }) -> { publicId, url },
 * remove(publicId), exists?({ publicId, url }) }. Swap providers by implementing the same two methods.
 */
export function createStorage({ config }) {
  const { provider, cloudinary } = config.storage;
  if (provider === 'cloudinary') return createCloudinaryStorage(cloudinary);

  if (config.isProduction) {
    throw new Error(
      'STORAGE_PROVIDER=local cannot be used in production: uploaded files would be lost on every deploy. Set STORAGE_PROVIDER=cloudinary.',
    );
  }
  return createLocalStorage({ directory: LOCAL_UPLOAD_DIR });
}
