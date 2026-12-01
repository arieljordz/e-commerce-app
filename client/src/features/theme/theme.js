// Colour theme preference: 'light', 'dark' or 'system' (follow the device).
// Stored per browser in localStorage; it is a display preference, not account data.
// public/theme-init.js applies the same rule before React loads, to avoid a flash.

import { useSyncExternalStore } from 'react';

export const THEME_KEY = 'theme';
export const THEME_CHOICES = ['light', 'dark', 'system'];

const listeners = new Set();

function readStored() {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return THEME_CHOICES.includes(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

let preference = typeof window === 'undefined' ? 'system' : readStored();

function systemQuery() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
}

/** The theme actually shown for a preference. */
export function resolveTheme(choice = preference) {
  if (choice === 'light' || choice === 'dark') return choice;
  return systemQuery()?.matches ? 'dark' : 'light';
}

function apply() {
  document.documentElement.dataset.theme = resolveTheme();
  listeners.forEach((listener) => listener());
}

export function getThemePreference() {
  return preference;
}

export function setThemePreference(choice) {
  if (!THEME_CHOICES.includes(choice)) return;
  preference = choice;
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Storage blocked (private mode, policy): the choice still applies for this visit.
  }
  apply();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Starts following device changes while the preference is 'system'. Call once at startup. */
export function initTheme() {
  preference = readStored();
  apply();
  systemQuery()?.addEventListener?.('change', () => {
    if (preference === 'system') apply();
  });
}

export function useThemePreference() {
  return useSyncExternalStore(subscribe, getThemePreference, () => 'system');
}
