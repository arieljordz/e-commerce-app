// Browser state the PWA components react to: connectivity, installation and updates.
// `beforeinstallprompt` can fire before React mounts, so it is captured at import time.

import { useSyncExternalStore } from 'react';

let installEvent = null;
let installed = false;
let reloadToUpdate = null;
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener) {
  listeners.add(listener);
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's own mini-infobar quiet; the store shows its own button instead.
    event.preventDefault();
    installEvent = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    installed = true;
    notify();
  });
}

export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/** iPhone or iPad with the store open in a browser, not from the Home Screen. */
function isIosBrowser() {
  const { userAgent, maxTouchPoints, standalone } = navigator;
  // iPads call themselves Macs, but no Mac has a touch screen.
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return ios && standalone !== true;
}

function installMethod() {
  if (installed) return null;
  if (installEvent) return 'prompt';
  return isIosBrowser() ? 'ios' : null;
}

/**
 * How the store can be installed here: 'prompt' (the browser offered its own dialog), 'ios'
 * (only by hand, through Share), or null when it can't be or already is.
 */
export function useInstallMethod() {
  return useSyncExternalStore(subscribe, installMethod, () => null);
}

/** Called when a newer build is ready; `reload` switches this page to it. */
export function announceUpdate(reload) {
  reloadToUpdate = reload;
  notify();
}

/** The function that switches to the new version, or null while there is none. */
export function useUpdate() {
  return useSyncExternalStore(
    subscribe,
    () => reloadToUpdate,
    () => null,
  );
}

/** Opens the browser's install dialog. Resolves to 'accepted', 'dismissed' or 'unavailable'. */
export async function promptInstall() {
  const event = installEvent;
  if (!event) return 'unavailable';
  // The event can only be used once.
  installEvent = null;
  notify();
  await event.prompt();
  const choice = await event.userChoice;
  return choice?.outcome ?? 'dismissed';
}
