import { useEffect } from 'react';
import { useMatches } from 'react-router';

const APP_NAME = import.meta.env.VITE_APP_NAME || 'My Online Store';

/**
 * Sets document.title from the deepest route's `handle.title`, so every page has
 * a distinct title for screen readers, tabs and history (WCAG 2.4.2).
 */
export function RouteTitle() {
  const matches = useMatches();
  const title = matches.findLast((match) => match.handle?.title)?.handle.title;
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
  return null;
}
