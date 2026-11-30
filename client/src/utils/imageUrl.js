const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;

/**
 * Asks Cloudinary for a resized, auto-format/quality copy of an image. Other
 * URLs (development uploads) are returned unchanged.
 */
export function imageUrl(url, { width } = {}) {
  if (!url) return '';
  const match = CLOUDINARY_UPLOAD.exec(url);
  if (!match || !width) return url;
  return `${match[1]}f_auto,q_auto,c_limit,w_${Math.round(width)}/${match[2]}`;
}
