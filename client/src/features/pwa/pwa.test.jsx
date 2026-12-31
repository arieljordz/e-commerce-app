import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { InstallAppButton } from './InstallAppButton.jsx';
import { ConnectionNotice } from './ConnectionNotice.jsx';
import { UpdateNotice } from './UpdateNotice.jsx';
import { announceUpdate } from './pwaState.js';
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
    render(<ConnectionNotice />);
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument();
    setOnline(false);
    expect(screen.getByRole('status')).toHaveTextContent(/You are offline/);
    setOnline(true);
    expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument();
  });
});

describe('install button on iPhone and iPad', () => {
  const setNavigator = (values) =>
    Object.entries(values).forEach(([key, value]) =>
      Object.defineProperty(window.navigator, key, { configurable: true, get: () => value }),
    );
  afterEach(() => {
    for (const key of ['userAgent', 'maxTouchPoints', 'standalone']) delete window.navigator[key];
  });

  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'],
    ['iPad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'],
  ])('shows the steps on %s, which has no install prompt', (_device, userAgent) => {
    setNavigator({ userAgent, maxTouchPoints: 5, standalone: false });
    render(<InstallAppButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Install app' }));
    expect(screen.getByRole('dialog', { name: 'Install app' })).toHaveTextContent(
      /Add to Home Screen/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is hidden when opened from the Home Screen, and on a Mac', () => {
    setNavigator({ userAgent: 'Mozilla/5.0 (iPhone)', maxTouchPoints: 5, standalone: true });
    const { unmount } = render(<InstallAppButton />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    setNavigator({
      userAgent: 'Mozilla/5.0 (Macintosh)',
      maxTouchPoints: 0,
      standalone: undefined,
    });
    render(<InstallAppButton />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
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

/** Enough of the browser's service worker objects to play an update through. */
function fakeBrowser({ controller = {} } = {}) {
  const registration = Object.assign(new EventTarget(), { installing: null, waiting: null });
  const container = Object.assign(new EventTarget(), {
    controller,
    register: vi.fn(async () => registration),
  });
  const windowRef = { document: { readyState: 'complete' }, location: { reload: vi.fn() } };
  const start = () =>
    act(async () => {
      registerServiceWorker({
        enabled: true,
        navigatorRef: { serviceWorker: container },
        windowRef,
      });
    });
  const install = () => {
    const worker = Object.assign(new EventTarget(), { state: 'installing', postMessage: vi.fn() });
    registration.installing = worker;
    act(() => {
      registration.dispatchEvent(new Event('updatefound'));
      Object.assign(registration, { installing: null, waiting: worker });
      worker.state = 'installed';
      worker.dispatchEvent(new Event('statechange'));
    });
    return worker;
  };
  const changeController = () =>
    act(() => {
      container.controller = {};
      container.dispatchEvent(new Event('controllerchange'));
    });
  return {
    container,
    registration,
    reload: windowRef.location.reload,
    start,
    install,
    changeController,
  };
}

describe('service worker registration', () => {
  it('registers /sw.js in production builds after the page has loaded', () => {
    const { container } = fakeBrowser();
    const listeners = {};
    const windowRef = {
      document: { readyState: 'loading' },
      addEventListener: (type, fn) => (listeners[type] = fn),
    };
    expect(
      registerServiceWorker({
        enabled: true,
        navigatorRef: { serviceWorker: container },
        windowRef,
      }),
    ).toBe(true);
    expect(container.register).not.toHaveBeenCalled();
    listeners.load();
    expect(container.register).toHaveBeenCalledWith('/sw.js');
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

describe('new version', () => {
  const MESSAGE = 'A new version is ready.';
  afterEach(() => act(() => announceUpdate(null)));

  it('is offered once installed, and Reload switches to it before reloading', async () => {
    const browser = fakeBrowser();
    render(<UpdateNotice />);
    await browser.start();
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();

    const worker = browser.install();
    expect(screen.getByRole('status')).toHaveTextContent(MESSAGE);
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(browser.reload).not.toHaveBeenCalled();
    browser.changeController();
    expect(browser.reload).toHaveBeenCalledOnce();
  });

  it('is offered when it was already waiting from an earlier visit', async () => {
    const browser = fakeBrowser();
    browser.registration.waiting = {};
    render(<UpdateNotice />);
    await browser.start();
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
  });

  it('is offered when another tab switched, without reloading this one by itself', async () => {
    const browser = fakeBrowser();
    render(<UpdateNotice />);
    await browser.start();
    browser.changeController();
    expect(browser.reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(browser.reload).toHaveBeenCalledOnce();
  });

  it('is not mentioned on a first visit', async () => {
    const browser = fakeBrowser({ controller: null });
    render(<UpdateNotice />);
    await browser.start();
    browser.install();
    browser.changeController();
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  });
});
