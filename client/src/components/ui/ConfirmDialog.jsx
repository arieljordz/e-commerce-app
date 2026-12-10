import { useEffect, useId, useRef } from 'react';
import { Button } from './Button.jsx';
import { FormAlert } from './FormAlert.jsx';

/**
 * A modal confirmation built on the native <dialog>: showModal() traps focus, makes the
 * page behind it inert, and closes on Esc. Focus starts on the safe choice (Cancel) and
 * returns to whatever opened the dialog when it closes.
 *
 * Controlled: the parent owns `open`. While `pending`, Esc, the backdrop and Cancel are
 * ignored so a request in flight can't be abandoned half-way.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  confirmIcon,
  pending = false,
  pendingLabel,
  error,
  onConfirm,
  onCancel,
  children,
}) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const dismiss = () => {
    if (!pending) onCancel();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      // Esc: keep React in charge of `open` instead of letting the browser close it.
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
    >
      {open && (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm();
          }}
          className="space-y-4 p-5 sm:p-6"
        >
          <div className="space-y-1">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="text-sm text-slate-600">
                {description}
              </p>
            )}
          </div>
          {children}
          <FormAlert>{error}</FormAlert>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={dismiss} disabled={pending} autoFocus>
              {cancelLabel}
            </Button>
            <Button
              type="submit"
              icon={confirmIcon}
              variant={tone === 'danger' ? 'danger' : 'primary'}
              loading={pending}
              loadingText={pendingLabel}
            >
              {confirmLabel}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
