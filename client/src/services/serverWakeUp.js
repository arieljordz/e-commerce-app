// Free hosting stops the server after a quiet time, and the next visit waits for it to start.
// This watches the GET requests made while the app opens, keeps retrying them until the server
// answers, and says what ConnectionNotice should show. Once the server has answered, later
// requests fail and retry as they always did.

import { useSyncExternalStore } from 'react';

export const SLOW_AFTER_MS = 4000;
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000]; // stays at the last one
export const MAX_RETRIES = 12;

/** Requests without an answer yet: { phase: 'pending' | 'slow' | 'retrying' | 'failed' }. */
const waiting = new Set();
/** Pauses between two tries; each function ends one early. */
const pauses = new Set();
const listeners = new Set();
let serverAnswered = false;

const notify = () => listeners.forEach((listener) => listener());

function setPhase(entry, phase) {
  entry.phase = phase;
  notify();
}

/** One message for all requests: it stays until none of them needs it. */
function getStatus() {
  const phases = new Set([...waiting].map((entry) => entry.phase));
  return ['retrying', 'slow', 'failed'].find((phase) => phases.has(phase)) ?? 'ok';
}

/** Tries every waiting request again now, with a fresh set of retries. */
export function retryNow() {
  for (const resume of [...pauses]) resume();
}

if (typeof window !== 'undefined') window.addEventListener('online', retryNow);

/**
 * Waits `ms`, or without `ms` until retryNow(). Resolves to true when retryNow() ended it;
 * rejects when the app cancels the request.
 */
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    let timer;
    const finish = (settle, value) => {
      clearTimeout(timer);
      pauses.delete(resume);
      signal?.removeEventListener('abort', cancel);
      settle(value);
    };
    const resume = () => finish(resolve, true);
    const cancel = () => finish(reject, signal.reason);

    pauses.add(resume);
    signal?.addEventListener('abort', cancel);
    if (ms !== undefined) timer = setTimeout(() => finish(resolve, false), ms);
  });
}

/**
 * Runs a GET request, retrying while the server cannot be reached (`error.unreachable`).
 * After the last retry the request stays open until retryNow(), so the page keeps its loading
 * state and nobody is treated as signed out just because the server is asleep.
 */
export async function untilServerAnswers(send, { signal } = {}) {
  const opening = !serverAnswered || waiting.size > 0;
  if (!opening) return send();

  const entry = { phase: 'pending' };
  waiting.add(entry);
  const slowTimer = setTimeout(() => {
    if (entry.phase === 'pending') setPhase(entry, 'slow');
  }, SLOW_AFTER_MS);

  try {
    let retries = 0;
    for (;;) {
      try {
        const result = await send();
        serverAnswered = true;
        return result;
      } catch (err) {
        if (!err?.unreachable) {
          // An API error such as 401 or 404 is an answer too; a cancelled request is not.
          if (err?.name !== 'AbortError') serverAnswered = true;
          throw err;
        }
      }

      const offline = !navigator.onLine;
      const gaveUp = !offline && retries === MAX_RETRIES;
      setPhase(entry, gaveUp ? 'failed' : 'retrying');
      // Offline tries are pointless, so they wait for the `online` event instead.
      const delay = RETRY_DELAYS_MS[Math.min(retries, RETRY_DELAYS_MS.length - 1)];
      const restarted = await pause(offline || gaveUp ? undefined : delay, signal);
      retries = restarted ? 0 : retries + 1;
      setPhase(entry, 'retrying');
    }
  } finally {
    clearTimeout(slowTimer);
    waiting.delete(entry);
    notify();
  }
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 'ok' | 'slow' | 'retrying' | 'failed' */
export function useServerStatus() {
  return useSyncExternalStore(subscribe, getStatus, () => 'ok');
}

/** For tests: the next request counts as the app opening again. */
export function resetServerWakeUp() {
  serverAnswered = false;
  waiting.clear();
  pauses.clear();
  notify();
}
