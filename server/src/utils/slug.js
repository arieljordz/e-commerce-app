import { randomBytes } from 'node:crypto';

/** "Café Mug — 350 ml" -> "cafe-mug-350-ml" */
export function slugify(text, maxLength = 80) {
  const slug = String(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug || 'item';
}

/**
 * Returns `base` if unused, otherwise `base-xxxx` with a random suffix.
 * `exists(slug)` checks the collection. The unique index remains the final
 * guard against a concurrent insert.
 */
export async function uniqueSlug(base, exists) {
  if (!(await exists(base))) return base;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `${base}-${randomBytes(3).toString('hex')}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error('Could not generate a unique slug');
}
