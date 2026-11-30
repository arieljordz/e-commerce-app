import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';
import { detectImageType } from '../utils/imageType.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const parser = multer({
  // Kept in memory: the file is checked, then streamed to storage. Never written
  // to disk under a client-chosen name.
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
});

/**
 * Accepts one image in the multipart field `image` and sets
 * req.image = { buffer, mimeType, extension }. The type comes from the file's
 * bytes (JPEG, PNG or WebP only).
 */
export function imageUpload(field = 'image') {
  const single = parser.single(field);
  return [
    single,
    function checkImage(req, _res, next) {
      if (!req.file) throw ApiError.badRequest(`Attach an image in the "${field}" field`);
      const type = detectImageType(req.file.buffer);
      if (!type) {
        throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Images must be JPEG, PNG or WebP');
      }
      req.image = { buffer: req.file.buffer, ...type };
      next();
    },
  ];
}
