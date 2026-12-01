// Registers public/sw.js in production builds only: in development a service worker
// would serve stale pages around Vite's hot reload.

export function registerServiceWorker({
  enabled = import.meta.env.PROD,
  navigatorRef = typeof navigator === 'undefined' ? undefined : navigator,
  windowRef = typeof window === 'undefined' ? undefined : window,
} = {}) {
  if (!enabled || !navigatorRef || !('serviceWorker' in navigatorRef)) return false;
  const register = () =>
    navigatorRef.serviceWorker.register('/sw.js').catch((err) => {
      // The store works without it; only installation and the offline page are lost.
      console.warn('Service worker registration failed', err?.message ?? err);
    });
  if (windowRef?.document?.readyState === 'complete') register();
  else windowRef?.addEventListener('load', register, { once: true });
  return true;
}
