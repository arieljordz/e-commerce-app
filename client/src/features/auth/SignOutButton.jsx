import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from './AuthContext.js';
import { ICON_SM, SignOutIcon } from '../../components/ui/icons.js';

/** `className` sets size and spacing; the default suits an inline header link. */
export function SignOutButton({
  className = 'px-2 py-1 text-sm',
  icon = false,
  iconSize = ICON_SM,
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    // Leave first: on a protected page, signing out would make its guard redirect to sign-in.
    await navigate('/', { replace: true });
    await logout();
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-busy={busy || undefined}
      className={`inline-flex items-center gap-2 rounded text-slate-600 hover:text-slate-900 disabled:opacity-60 ${className}`}
    >
      {icon && <SignOutIcon size={iconSize} className="shrink-0" />}
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
