import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from './AuthContext.js';

export function SignOutButton({ className = '' }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    await logout();
    navigate('/', { replace: true });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-busy={busy || undefined}
      className={`rounded px-2 py-1 text-sm text-slate-600 hover:text-slate-900 disabled:opacity-60 ${className}`}
    >
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
