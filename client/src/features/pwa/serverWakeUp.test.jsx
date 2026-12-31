import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { apiRequest } from '../../services/apiClient.js';
import { MAX_RETRIES } from '../../services/serverWakeUp.js';
import { renderApp } from '../../test/renderApp.jsx';

const WAKING = 'The server is waking up. After a quiet time this can take a minute.';
const RETRYING = 'Cannot reach the server. Trying again…';
const OFFLINE = 'You are offline. The app continues when you are connected.';
const FAILED = 'The server could not be reached.';
const NOTICES = [WAKING, RETRYING, OFFLINE, FAILED];

// Longer than 1 + 2 + 4 + 8 × 9 seconds: every retry has been used.
const ALL_RETRIES_MS = 80_000;

const HOSTING_PAGE = () =>
  new Response('<!doctype html><title>Starting</title>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
const networkError = () => {
  throw new TypeError('Failed to fetch');
};

/** What the awake API answers a guest. */
function answer(url) {
  if (url.endsWith('/store')) return Response.json({ data: { storeName: 'Aling Nena' } });
  const status = /\/auth\/(me|refresh)$/.test(url) ? 401 : 404;
  return Response.json({ error: { code: 'X', message: 'No' } }, { status });
}

let calls;
/** `respond(url, init, try number of that address)` stands in for the server. */
function mockServer(respond) {
  calls = [];
  vi.stubGlobal('fetch', async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push(key);
    // Never left open: one refresh is shared by all requests, so it would hold up the next test.
    if (url.endsWith('/auth/refresh')) return answer(url);
    return respond(url, init, countOf(key));
  });
}
const countOf = (key) => calls.filter((call) => call === key).length;

const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

const answerAfter = (ms, url) =>
  new Promise((resolve) => {
    setTimeout(() => resolve(answer(url)), ms);
  });

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

function expectNotice(expected) {
  const shown = NOTICES.filter((text) => screen.queryAllByText(text).length > 0);
  expect(shown).toEqual(expected ? [expected] : []);
  if (expected) expect(screen.getByText(expected)).toHaveAttribute('role', 'status');
}

/** The sign-in page needs the session check, and the header shows the loaded store name. */
function expectLoaded() {
  expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
  expect(screen.getAllByText('Aling Nena').length).toBeGreaterThan(0);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('while the app opens', () => {
  it('shows nothing when the server answers in time', async () => {
    mockServer((url) => answerAfter(3900, url));
    renderApp('/login');
    for (let i = 0; i < 39; i += 1) {
      await wait(100);
      expectNotice(null);
    }
    await wait(5000);
    expectNotice(null);
    expectLoaded();
  });

  it('says the server is waking up after 4 seconds, then shows the data', async () => {
    mockServer((url) => answerAfter(45_000, url));
    renderApp('/login');
    await wait(3999);
    expectNotice(null);
    await wait(1);
    expectNotice(WAKING);
    await wait(40_000);
    expectNotice(WAKING);
    expect(countOf('GET /store')).toBe(1);

    await wait(1000);
    expectNotice(null);
    await wait(100);
    expectLoaded();
  });

  it.each([
    ['a network failure', networkError],
    ['a 502', () => new Response('Bad gateway', { status: 502 })],
    ['a 503', () => Response.json({}, { status: 503 })],
    ['a 504', () => new Response('', { status: 504 })],
    ['a page from the hosting', HOSTING_PAGE],
  ])('recovers from %s without a refresh', async (_what, fail) => {
    mockServer((url, _init, attempt) => (attempt === 1 ? fail() : answer(url)));
    renderApp('/login');
    await wait(0);
    expectNotice(RETRYING);
    await wait(1000);
    await wait(100);
    expectNotice(null);
    expectLoaded();
  });

  it('retries after 1, 2, 4 and then every 8 seconds, 12 times, and then offers "Try again"', async () => {
    let awake = false;
    mockServer((url) => (awake ? answer(url) : networkError()));
    renderApp('/login');
    await wait(0);
    let tries = 1;
    for (const seconds of [1, 2, 4, ...Array(9).fill(8)]) {
      await wait(seconds * 1000 - 1);
      expect(countOf('GET /store')).toBe(tries);
      expectNotice(RETRYING);
      await wait(1);
      tries += 1;
      expect(countOf('GET /store')).toBe(tries);
    }
    expect(tries).toBe(MAX_RETRIES + 1);
    expectNotice(FAILED);
    await wait(60_000);
    expect(countOf('GET /store')).toBe(tries);

    // A press while the server is still down starts a new round.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(0);
    expectNotice(RETRYING);
    await wait(ALL_RETRIES_MS);
    expectNotice(FAILED);

    awake = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(100);
    expectNotice(null);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expectLoaded();
  });

  it.each([400, 401, 403, 404, 500])('takes a %s as an answer', async (status) => {
    mockServer(() => Response.json({ error: { code: 'X', message: 'No' } }, { status }));
    const request = apiRequest('/things');
    await expect(request).rejects.toMatchObject({ status, message: 'No' });
    expect(countOf('GET /things')).toBe(1);

    // The server is awake, so a later failure is reported at once, as before.
    mockServer(networkError);
    await expect(apiRequest('/things')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(countOf('GET /things')).toBe(1);
  });

  it('shows no message and does not retry when the API answers 401 and 404', async () => {
    mockServer(answer);
    renderApp('/login');
    await wait(ALL_RETRIES_MS);
    expectNotice(null);
    expect(countOf('GET /auth/me')).toBe(1);
  });

  it('keeps one message until the last request has its answer', async () => {
    mockServer((url) => answerAfter(url.endsWith('/store') ? 30_000 : 6000, url));
    renderApp('/login');
    await wait(5000);
    expectNotice(WAKING);
    await wait(10_000);
    // The session check is done, the store details are not.
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expectNotice(WAKING);
    await wait(15_000);
    expectNotice(null);
  });

  it('shows the message on a protected page too, before there is any layout', async () => {
    mockServer(() => new Promise(() => {}));
    renderApp('/admin');
    await wait(4000);
    expectNotice(WAKING);
  });
});

describe('offline', () => {
  it('comes before the other messages, and loading continues when connected', async () => {
    let connected = false;
    mockServer((url) => (connected ? answer(url) : networkError()));
    setOnline(false);
    renderApp('/login');
    await wait(5000);
    expectNotice(OFFLINE);
    // Being offline does not use up the retries.
    await wait(10 * 60_000);
    expectNotice(OFFLINE);
    expect(countOf('GET /store')).toBe(1);

    connected = true;
    setOnline(true);
    await wait(100);
    expectNotice(null);
    expectLoaded();
  });

  it('replaces the waking-up message', async () => {
    mockServer(() => new Promise(() => {}));
    renderApp('/login');
    await wait(4000);
    expectNotice(WAKING);
    setOnline(false);
    expectNotice(OFFLINE);
    setOnline(true);
    expectNotice(WAKING);
  });
});

describe('requests', () => {
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('never retries %s', async (method) => {
    mockServer(networkError);
    await expect(apiRequest('/things', { method })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    await wait(ALL_RETRIES_MS);
    expect(countOf(`${method} /things`)).toBe(1);
  });

  it('forgets a request the app cancelled while it waited to retry', async () => {
    mockServer(networkError);
    const controller = new AbortController();
    const request = apiRequest('/things', { signal: controller.signal });
    const outcome = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    await wait(500);
    controller.abort();
    await outcome;
    expect(vi.getTimerCount()).toBe(0);
    await wait(ALL_RETRIES_MS);
    expect(countOf('GET /things')).toBe(1);
  });

  it('forgets a request the app cancelled while it was running', async () => {
    mockServer(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    );
    const controller = new AbortController();
    const request = apiRequest('/things', { signal: controller.signal });
    const outcome = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await outcome;
    expect(vi.getTimerCount()).toBe(0);
  });
});
