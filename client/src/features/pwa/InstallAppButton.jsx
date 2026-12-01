import { promptInstall, useCanInstall } from './pwaState.js';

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
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
      </svg>
      Install app
    </button>
  );
}
