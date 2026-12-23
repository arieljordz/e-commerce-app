import { useId } from 'react';

/**
 * Labelled input with optional hint and error. `trailing` renders inside the right edge of
 * the input (e.g. a show-password button) and receives the input's id.
 */
export function TextField({ label, error, hint, id, className = '', trailing, ...inputProps }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  const input = (
    <input
      id={inputId}
      aria-invalid={error ? true : undefined}
      aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
      className={`block min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm transition-colors placeholder:text-slate-400 disabled:bg-slate-50 sm:min-h-10 ${
        trailing ? 'pr-12' : 'mt-1'
      } ${error ? 'border-red-600' : 'border-slate-300 hover:border-slate-400'}`}
      {...inputProps}
    />
  );

  return (
    <div className={className}>
      <label htmlFor={inputId} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      {trailing ? (
        <div className="relative mt-1">
          {input}
          <div className="absolute inset-y-0 right-0 flex items-center">{trailing(inputId)}</div>
        </div>
      ) : (
        input
      )}
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
