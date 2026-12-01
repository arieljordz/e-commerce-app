import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { InstallAppButton } from './InstallAppButton.jsx';
import { OfflineNotice } from './OfflineNotice.jsx';
import { registerServiceWorker } from './registerServiceWorker.js';

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

afterEach(() => {
  setOnline(true);
});

describe('offline notice', () => {
  it('appears while offline and goes away when the connection returns', () => {
    render(<OfflineNotice />);
    expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument();
    setOnline(false);
    expect(screen.getByRole('status')).toHaveTextContent(/You're offline/);
    setOnline(true);
    expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument();
  });
});

describe('install button', () => {
  it('shows only after the browser offers installation, and opens its dialog', async () => {
    render(<InstallAppButton />);
    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();

    const offer = new Event('beforeinstallprompt', { cancelable: true });
    offer.prompt = vi.fn(async () => {});
    offer.userChoice = Promise.resolve({ outcome: 'accepted' });
    act(() => {
      window.dispatchEvent(offer);
    });
    expect(offer.defaultPrevented).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Install app' }));
    });
    expect(offer.prompt).toHaveBeenCalledTimes(1);
    // The browser allows one prompt per offer.
    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
  });

  it('stays hidden once the app is installed', () => {
    render(<InstallAppButton />);
    const offer = new Event('beforeinstallprompt', { cancelable: true });
    act(() => {
      window.dispatchEvent(offer);
    });
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
  });
});

describe('service worker registration', () => {
  it('registers /sw.js in production builds after the page has loaded', () => {
    const register = vi.fn(async () => {});
    const listeners = {};
    const windowRef = {
      document: { readyState: 'loading' },
      addEventListener: (type, fn) => (listeners[type] = fn),
    };
    expect(
      registerServiceWorker({
        enabled: true,
        navigatorRef: { serviceWorker: { register } },
        windowRef,
      }),
    ).toBe(true);
    expect(register).not.toHaveBeenCalled();
    listeners.load();
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('does nothing in development or without service worker support', () => {
    const register = vi.fn();
    expect(
      registerServiceWorker({ enabled: false, navigatorRef: { serviceWorker: { register } } }),
    ).toBe(false);
    expect(registerServiceWorker({ enabled: true, navigatorRef: {} })).toBe(false);
    expect(register).not.toHaveBeenCalled();
  });
});
