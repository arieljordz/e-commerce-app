import { useId } from 'react';

const inputClass = (error) =>
  `mt-1 block min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm transition-colors disabled:bg-slate-50 sm:min-h-10 ${
    error ? 'border-red-600' : 'border-slate-300 hover:border-slate-400'
  }`;

function FieldShell({ id, label, hint, error, className, children }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id, hint, error) {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
}

export function TextAreaField({ label, hint, error, className = '', id, ...props }) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} className={className}>
      <textarea
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={inputClass(error)}
        {...props}
      />
    </FieldShell>
  );
}

export function SelectField({ label, hint, error, className = '', id, children, ...props }) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} className={className}>
      <select
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={inputClass(error)}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  );
}

export function CheckboxField({ label, className = '', ...props }) {
  return (
    // The whole label is the tap target: 44px tall on touch-sized screens.
    <label className={`flex min-h-11 items-center gap-2 text-sm md:min-h-0 ${className}`}>
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 rounded border-slate-300 md:h-4 md:w-4"
        {...props}
      />
      {label}
    </label>
  );
}

/** A titled admin card section. */
export function Panel({ title, description, actions, children }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={id} className="text-lg font-semibold">
            {title}
          </h2>
          {description && <p className="text-sm text-slate-600">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

const BADGES = {
  draft: 'bg-slate-100 text-slate-700',
  active: 'bg-green-100 text-green-800',
  archived: 'bg-amber-100 text-amber-800',
};

export function StatusBadge({ status }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${BADGES[status] ?? BADGES.draft}`}
    >
      {status}
    </span>
  );
}
