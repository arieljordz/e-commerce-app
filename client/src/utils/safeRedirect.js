/**
 * Only same-site paths are allowed as redirect targets (prevents open redirects).
 * Rejects absolute URLs and protocol-relative paths like //evil.example or /\evil.example.
 */
export function safeRedirect(target, user) {
  if (typeof target === 'string' && /^\/(?![/\\])/.test(target)) return target;
  return user?.role === 'admin' ? '/admin' : '/account';
}
