import { ErrorIcon, ICON_SM, SuccessIcon, WarningIcon } from './icons.js';

const TONES = {
  error: 'border-red-200 bg-red-50 text-red-800',
  success: 'border-green-200 bg-green-50 text-green-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
};

/** Announced by screen readers when it appears (alert for errors, status for success/warning). */
export function FormAlert({ tone = 'error', children }) {
  if (!children) return null;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex gap-2 rounded-lg border px-3 py-2.5 text-sm ${TONES[tone]}`}
    >
      {tone === 'error' && <ErrorIcon size={ICON_SM} className="mt-0.5 shrink-0" />}
      {tone === 'warning' && <WarningIcon size={ICON_SM} className="mt-0.5 shrink-0" />}
      {tone === 'success' && <SuccessIcon size={ICON_SM} className="mt-0.5 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
