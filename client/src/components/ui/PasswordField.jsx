import { useState } from 'react';
import { TextField } from './TextField.jsx';
import { HidePasswordIcon, ICON_MD, ShowPasswordIcon } from './icons.js';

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
          className="inline-flex h-11 w-11 sm:mr-1 sm:h-9 sm:w-10 items-center justify-center rounded text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-fern"
        >
          {/* Crossed-out eye while the password is shown, as before. */}
          {visible ? <HidePasswordIcon size={ICON_MD} /> : <ShowPasswordIcon size={ICON_MD} />}
        </button>
      )}
    />
  );
}
