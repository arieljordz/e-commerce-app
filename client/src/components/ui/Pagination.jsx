import { ICON_SM, NextIcon, PreviousIcon } from './icons.js';

/** Previous / next pagination. `onChange(page)` is called with the new page. */
export function Pagination({ page, totalPages, onChange, label = 'Pagination' }) {
  if (totalPages <= 1) return null;
  const button =
    'inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-3">
      <button
        type="button"
        className={button}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <PreviousIcon size={ICON_SM} />
        Previous
      </button>
      <span className="text-sm text-slate-600">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        className={button}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next
        <NextIcon size={ICON_SM} />
      </button>
    </nav>
  );
}
