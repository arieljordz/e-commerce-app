import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CloseIcon, ErrorIcon, ICON_MD, ICON_SM, SuccessIcon } from './icons.js';
import { dismissToast, useToast } from './toastState.js';

const VISIBLE_MS = 6000;

/**
 * Shows the latest toast above the phone bars (bottom right from md). It goes away on its
 * own, but not while it is hovered or focused, so there is always time to use its link.
 */
export function Toaster() {
  const toast = useToast();
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!toast || held) return undefined;
    const timer = setTimeout(dismissToast, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast, held]);

  // Nothing carries over to another layout.
  useEffect(() => dismissToast, []);

  const close = () => {
    setHeld(false);
    dismissToast();
  };
  const Icon = toast?.tone === 'error' ? ErrorIcon : SuccessIcon;

  return (
    // The live region is always present, so screen readers announce what is put in it.
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-40 flex justify-center md:left-auto md:right-6 md:bottom-6"
    >
      {toast && (
        <div
          key={toast.id}
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="pointer-events-auto flex w-full max-w-sm animate-rise items-center gap-3 rounded-xl border border-volt/40 bg-pine py-2 pr-2 pl-4 text-sm text-on-dark shadow-xl"
        >
          <Icon
            size={ICON_MD}
            className={`shrink-0 ${toast.tone === 'error' ? 'text-red-300' : 'text-volt'}`}
          />
          <p className="min-w-0 flex-1">{toast.message}</p>
          {toast.action && (
            <Link
              to={toast.action.to}
              onClick={close}
              className="inline-flex min-h-11 items-center px-1 font-semibold whitespace-nowrap text-volt underline-offset-4 hover:underline"
            >
              {toast.action.label}
            </Link>
          )}
          <button
            type="button"
            onClick={close}
            className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-emerald-100 hover:text-on-dark"
          >
            <span className="sr-only">Dismiss message</span>
            <CloseIcon size={ICON_SM} />
          </button>
        </div>
      )}
    </div>
  );
}
