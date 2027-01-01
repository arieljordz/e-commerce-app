import { createHash } from 'node:crypto';

const API_BASE = 'https://api.cloudinary.com/v1_1';
const TIMEOUT_MS = 20_000;

/**
 * Cloudinary signature: SHA-1 of the sorted `key=value` pairs joined by "&",
 * followed by the API secret. https://cloudinary.com/documentation/authentication_signatures
 */
export function signCloudinaryParams(params, apiSecret) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1')
    .update(payload + apiSecret)
    .digest('hex');
}

/**
 * Uploads and deletes images with Cloudinary's signed REST API. The API secret
 * stays on the server; the browser only ever sends files to our API.
 */
export function createCloudinaryStorage({
  cloudName,
  apiKey,
  apiSecret,
  folder,
  fetchImpl = fetch,
}) {
  async function call(endpoint, params, file) {
    const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
    const form = new FormData();
    for (const [key, value] of Object.entries(signed)) form.append(key, String(value));
    form.append('api_key', apiKey);
    form.append('signature', signCloudinaryParams(signed, apiSecret));
    if (file) form.append('file', new Blob([file.buffer], { type: file.mimeType }));

    const response = await fetchImpl(`${API_BASE}/${cloudName}/image/${endpoint}`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      // Cloudinary error messages do not contain credentials.
      throw new Error(
        `Cloudinary ${endpoint} failed (${response.status}): ${body?.error?.message ?? 'unknown error'}`,
      );
    }
    return body;
  }

  return {
    provider: 'cloudinary',

    async upload(buffer, { mimeType }) {
      const result = await call('upload', { folder }, { buffer, mimeType });
      return { publicId: result.public_id, url: result.secure_url };
    },

    async remove(publicId) {
      await call('destroy', { public_id: publicId, invalidate: 'true' });
    },

    /** Whether a photo is still stored: true, false, or null when that cannot be told. */
    async exists({ url }) {
      // Only addresses of this account: `url` comes from a file that was uploaded.
      if (!url.startsWith(`https://res.cloudinary.com/${cloudName}/`)) return null;
      const response = await fetchImpl(url, {
        method: 'HEAD',
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return false;
      return response.ok ? true : null;
    },
  };
}
