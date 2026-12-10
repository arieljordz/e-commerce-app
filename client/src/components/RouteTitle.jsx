import { useEffect } from 'react';
import { useMatches } from 'react-router';
import { useStoreName } from '../features/catalog/queries.js';

/**
 * Sets document.title from the deepest route's `handle.title`, so every page has
 * a distinct title for screen readers, tabs and history (WCAG 2.4.2).
 */
export function RouteTitle() {
  const matches = useMatches();
  const storeName = useStoreName();
  const title = matches.findLast((match) => match.handle?.title)?.handle.title;
  useEffect(() => {
    document.title = title ? `${title} · ${storeName}` : storeName;
  }, [title, storeName]);
  return null;
}
