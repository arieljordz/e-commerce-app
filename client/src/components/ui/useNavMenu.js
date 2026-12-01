import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

/**
 * Open/closed state for a collapsible site menu on small screens.
 * Closes on navigation and on Escape (focus returns to the button).
 */
export function useNavMenu() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const [path, setPath] = useState(location.pathname + location.search);

  // Close when the route changes (state reset during render, not in an effect).
  const current = location.pathname + location.search;
  if (current !== path) {
    setPath(current);
    if (open) setOpen(false);
  }

  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        document.querySelector('[data-menu-toggle]')?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return { open, toggle: () => setOpen((v) => !v), close: () => setOpen(false) };
}
