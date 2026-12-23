// Short messages that confirm something happened ("Added to your cart.").
// Errors that need fixing stay next to the control that caused them (FormAlert).
import { useSyncExternalStore } from 'react';

let current = null;
let nextId = 1;
const listeners = new Set();

function set(value) {
  current = value;
  listeners.forEach((listener) => listener());
}

/** Shows one message, replacing the previous. `action` is an optional link: { to, label }. */
export function showToast({ message, tone = 'success', action = null }) {
  set({ id: nextId++, message, tone, action });
}

export function dismissToast() {
  if (current) set(null);
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getToast = () => current;

export function useToast() {
  return useSyncExternalStore(subscribe, getToast, () => null);
}
