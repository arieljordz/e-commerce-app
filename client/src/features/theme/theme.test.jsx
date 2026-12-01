import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeToggle } from './ThemeToggle.jsx';
import { initTheme, resolveTheme, setThemePreference } from './theme.js';

let deviceDark = false;
let onDeviceChange = null;

beforeEach(() => {
  deviceDark = false;
  onDeviceChange = null;
  window.localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return deviceDark;
    },
    addEventListener: (_type, fn) => {
      onDeviceChange = fn;
    },
  }));
  initTheme();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const theme = () => document.documentElement.dataset.theme;

describe('colour theme', () => {
  it('follows the device until the visitor picks one', () => {
    expect(theme()).toBe('light');
    deviceDark = true;
    act(() => onDeviceChange());
    expect(theme()).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
  });

  it('remembers an explicit choice and ignores device changes', () => {
    setThemePreference('dark');
    expect(theme()).toBe('dark');
    expect(window.localStorage.getItem('theme')).toBe('dark');

    initTheme(); // next visit
    expect(theme()).toBe('dark');
    deviceDark = false;
    act(() => onDeviceChange());
    expect(theme()).toBe('dark');
  });

  it('forgets the choice when set back to the device', () => {
    setThemePreference('dark');
    setThemePreference('system');
    expect(window.localStorage.getItem('theme')).toBeNull();
    expect(theme()).toBe('light');
  });

  it('ignores unknown values', () => {
    window.localStorage.setItem('theme', 'purple');
    initTheme();
    expect(theme()).toBe('light');
    setThemePreference('purple');
    expect(theme()).toBe('light');
  });

  it('toggle buttons switch the theme and show which is on', () => {
    render(<ThemeToggle />);
    expect(screen.getByRole('group', { name: 'Colour theme' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Match device' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(theme()).toBe('dark');
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'false');
  });
});
