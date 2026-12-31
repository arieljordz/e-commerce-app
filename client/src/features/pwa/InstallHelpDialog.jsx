import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/ui/Button.jsx';

/**
 * How to install on iPhone and iPad. Rendered on the body, so it stays visible when the menu
 * that holds the button closes, and does not take on the footer's colours.
 */
export function InstallHelpDialog({ open, onClose }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Esc: keep React in charge of `open` instead of letting the browser close it.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
    >
      {open && (
        <div className="space-y-4 p-5 sm:p-6">
          <h2 id={titleId} className="text-lg font-semibold">
            Install app
          </h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>
              Tap your browser’s <strong>Share</strong> button. If you don’t see it, open the
              browser’s menu first.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong>Add</strong>.
            </li>
          </ol>
          <p className="text-sm text-slate-600">
            No “Add to Home Screen”? Open this page in Safari and try again.
          </p>
          <div className="flex justify-end">
            <Button onClick={onClose} autoFocus>
              Got it
            </Button>
          </div>
        </div>
      )}
    </dialog>,
    document.body,
  );
}
