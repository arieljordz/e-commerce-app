import { useCallback, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog.jsx';

/**
 * Promise-based replacement for window.confirm():
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (await confirm({ title: 'Delete this?', confirmLabel: 'Delete', tone: 'danger' })) …
 *   return <>…{confirmDialog}</>;
 *
 * Resolves true on confirm, false on Cancel, Esc or a backdrop click.
 */
export function useConfirm() {
  const [request, setRequest] = useState(null);
  const confirm = useCallback(
    (options) => new Promise((resolve) => setRequest({ options, resolve })),
    [],
  );
  const settle = (result) => {
    request?.resolve(result);
    setRequest(null);
  };
  const dialog = (
    <ConfirmDialog
      {...request?.options}
      open={request !== null}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );
  return [confirm, dialog];
}
