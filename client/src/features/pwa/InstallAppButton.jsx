import { useState } from 'react';
import { InstallHelpDialog } from './InstallHelpDialog.jsx';
import { promptInstall, useInstallMethod } from './pwaState.js';
import { ICON_SM, InstallIcon } from '../../components/ui/icons.js';

const PILL =
  'inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1 text-sm hover:border-fern hover:bg-mint hover:text-forest';

/**
 * Shown only where the store can be installed: when the browser offers it (Chrome, Edge,
 * Android), or on iPhone and iPad, which have no install prompt, so the button shows the steps.
 * `className` replaces the default pill look; `labelClassName` can hide the text visually.
 */
export function InstallAppButton({ className = PILL, iconSize = ICON_SM, labelClassName }) {
  const method = useInstallMethod();
  const [helpOpen, setHelpOpen] = useState(false);
  if (!method) return null;
  return (
    <>
      <button
        type="button"
        title="Install app"
        onClick={method === 'ios' ? () => setHelpOpen(true) : promptInstall}
        className={className}
      >
        <InstallIcon size={iconSize} className="shrink-0" />
        <span className={labelClassName}>Install app</span>
      </button>
      {method === 'ios' && <InstallHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />}
    </>
  );
}
