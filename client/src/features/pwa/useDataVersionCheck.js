import { useEffect } from 'react';
import { apiRequest } from '../../services/apiClient.js';

const AT_MOST_EVERY_MS = 60_000;

/**
 * Coming back to an open page asks the API which data it has (see services/dataVersion.js).
 * Nothing is asked while nobody looks, so a sleeping server is left to sleep.
 */
export function useDataVersionCheck() {
  useEffect(() => {
    let askedAt = Date.now();
    const ask = () => {
      if (document.visibilityState !== 'visible' || Date.now() - askedAt < AT_MOST_EVERY_MS) return;
      askedAt = Date.now();
      apiRequest('/store/version').catch(() => {});
    };
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, []);
}
