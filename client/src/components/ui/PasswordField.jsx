import { useState } from 'react';
import { TextField } from './TextField.jsx';

function EyeIcon({ crossed }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.75" />
      {crossed && <path d="M4 20 20 4" />}
    </svg>
  );
}

/**
 * Password input with a button that shows or hides what was typed, so people can check it.
 * Takes the same props as TextField (except `type`). The button is named after the field
 * ("Show new password"); pass `toggleLabel` (the part after "Show") when that reads badly.
 */
export function PasswordField({ toggleLabel, ...props }) {
  const [visible, setVisible] = useState(false);
  const what = toggleLabel ?? props.label.toLowerCase();
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      // Stop autocorrect/capitalisation touching the password while it is shown as text.
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      // Edge draws its own reveal button on password inputs; ours replaces it.
      className={`${props.className ?? ''} [&_input::-ms-reveal]:hidden`}
      trailing={(inputId) => (
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-controls={inputId}
          aria-pressed={visible}
          aria-label={`Show ${what}`}
          title={`${visible ? 'Hide' : 'Show'} ${what}`}
          className="mr-1 inline-flex h-9 w-10 items-center justify-center rounded text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-fern"
        >
          <EyeIcon crossed={visible} />
        </button>
      )}
    />
  );
}
