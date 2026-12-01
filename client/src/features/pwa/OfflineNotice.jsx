import { useOnline } from './pwaState.js';

/** A thin bar while the device has no connection; actions would fail until it returns. */
export function OfflineNotice() {
  const online = useOnline();
  return (
    <div role="status" aria-live="polite">
      {!online && (
        <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          You're offline. Prices, stock and checkout need a connection; this page updates when
          you're back online.
        </p>
      )}
    </div>
  );
}
