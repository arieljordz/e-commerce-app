// Detects an image type from its first bytes. The browser-supplied MIME type
// and file name are never trusted. SVG is deliberately not accepted (it can
// carry scripts).

const SIGNATURES = [
  {
    mimeType: 'image/jpeg',
    extension: 'jpg',
    test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mimeType: 'image/png',
    extension: 'png',
    test: (b) =>
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mimeType: 'image/webp',
    extension: 'webp',
    // "RIFF" <size> "WEBP"
    test: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  },
];

/** @returns {{ mimeType: string, extension: string } | null} */
export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  const match = SIGNATURES.find((signature) => signature.test(buffer));
  return match ? { mimeType: match.mimeType, extension: match.extension } : null;
}
