import { promptInstall, useCanInstall } from './pwaState.js';
import { ICON_SM, InstallIcon } from '../../components/ui/icons.js';

/**
 * Shown only when the browser says the store can be installed (Chrome, Edge, Android).
 * Safari has no install prompt: there, people use Share → Add to Home Screen.
 */
export function InstallAppButton({ className = '' }) {
  const canInstall = useCanInstall();
  if (!canInstall) return null;
  return (
    <button
      type="button"
      onClick={promptInstall}
      className={`inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1 text-sm hover:border-fern hover:bg-mint hover:text-forest ${className}`}
    >
      <InstallIcon size={ICON_SM} />
      Install app
    </button>
  );
}
