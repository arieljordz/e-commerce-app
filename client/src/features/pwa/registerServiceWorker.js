// Registers public/sw.js in production builds only: in development a service worker
// would serve stale pages around Vite's hot reload.

import { announceUpdate } from './pwaState.js';

/** Offers a reload when a newer build has been saved next to the one this page runs on. */
function watchForUpdates(registration, container, windowRef) {
  const reload = () => {
    if (!registration.waiting) {
      windowRef.location.reload();
      return;
    }
    // Reload only once the new worker is in charge, or the old page would come back.
    container.addEventListener('controllerchange', () => windowRef.location.reload(), {
      once: true,
    });
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  };
  // Without a controller this is the first visit: there is no older version to replace.
  const announce = () => {
    if (container.controller) announceUpdate(reload);
  };
  const track = (worker) =>
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') announce();
    });

  if (registration.waiting) announce();
  track(registration.installing);
  registration.addEventListener('updatefound', () => track(registration.installing));

  // Another tab switched to the new version; this one still runs the old code.
  let controlled = Boolean(container.controller);
  container.addEventListener('controllerchange', () => {
    if (controlled) announce();
    controlled = true;
  });
}

export function registerServiceWorker({
  enabled = import.meta.env.PROD,
  navigatorRef = typeof navigator === 'undefined' ? undefined : navigator,
  windowRef = typeof window === 'undefined' ? undefined : window,
} = {}) {
  if (!enabled || !navigatorRef || !('serviceWorker' in navigatorRef)) return false;
  const container = navigatorRef.serviceWorker;
  const register = () =>
    container
      .register('/sw.js')
      .then((registration) => watchForUpdates(registration, container, windowRef))
      .catch((err) => {
        // The store works without it; only installing and opening from the saved copy are lost.
        console.warn('Service worker registration failed', err?.message ?? err);
      });
  if (windowRef?.document?.readyState === 'complete') register();
  else windowRef?.addEventListener('load', register, { once: true });
  return true;
}
