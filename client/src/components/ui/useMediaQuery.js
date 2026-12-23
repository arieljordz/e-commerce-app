import { useCallback, useSyncExternalStore } from 'react';

/** Below Tailwind's `md`: phones, where the bottom bars are shown. */
export const PHONE = '(max-width: 767.98px)';

const media = (query) =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query)
    : null;

/**
 * True while the media query matches. For the few cases where CSS alone would put the same
 * link or button on the page twice; otherwise use Tailwind breakpoints.
 */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (listener) => {
      const list = media(query);
      list?.addEventListener?.('change', listener);
      return () => list?.removeEventListener?.('change', listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => media(query)?.matches ?? false,
    () => false,
  );
}
