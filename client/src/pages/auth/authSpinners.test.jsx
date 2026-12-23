import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const FORMS = [
  {
    path: '/login',
    api: '/auth/login',
    fields: { Email: 'juan@example.com', Password: 'secret password' },
    button: 'Sign in',
    waiting: 'Signing in…',
    success: [200, { data: { user: customerUser } }],
    after: 'Profile',
  },
  {
    path: '/register',
    api: '/auth/register',
    fields: { 'Full name': 'Juan', Email: 'juan@example.com', Password: 'long enough password' },
    button: 'Create account',
    waiting: 'Creating account…',
    success: [201, { data: { user: customerUser } }],
    after: 'Profile',
  },
  {
    path: '/forgot-password',
    api: '/auth/forgot-password',
    fields: { Email: 'juan@example.com' },
    button: 'Send reset link',
    waiting: 'Sending…',
    success: [200, { data: { message: 'Check your email' } }],
    after: null,
  },
  {
    path: '/reset-password',
    hash: '#token=abcdefghijklmnopqrstuvwxyz',
    api: '/auth/reset-password',
    fields: { 'New password': 'a new password', 'Repeat new password': 'a new password' },
    button: 'Save new password',
    waiting: 'Saving…',
    success: [204],
    after: 'Password updated',
  },
];

const FAILURE = [500, { error: { code: 'INTERNAL', message: 'Something broke' } }];
const spinnerIn = (button) => button.querySelector('.animate-spin');

/** Holds one API call until `release()`; every other call goes straight through. */
function holdRequest(api) {
  const answer = globalThis.fetch;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  vi.stubGlobal('fetch', async (url, options) => {
    if (String(url).endsWith(api)) await gate;
    return answer(url, options);
  });
  return () => act(async () => release());
}

async function submit(form, response) {
  mockSession(null, { [`POST ${form.api}`]: response });
  const release = holdRequest(form.api);
  if (form.hash) window.history.replaceState(null, '', form.path + form.hash);
  renderApp(form.path);

  const button = await screen.findByRole('button', { name: form.button });
  expect(button.querySelector('svg')).toBeInTheDocument();
  expect(spinnerIn(button)).toBeNull();
  for (const [label, value] of Object.entries(form.fields)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  const consent = screen.queryByRole('checkbox');
  if (consent) fireEvent.click(consent);
  fireEvent.click(button);

  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleName(form.waiting);
  expect(spinnerIn(button)).toHaveAttribute('aria-hidden', 'true');
  expect(button.querySelector('svg')).toBeNull();
  return { button, release };
}

describe.each(FORMS)('Spinner on $path', (form) => {
  it('goes away when the request fails', async () => {
    const { button, release } = await submit(form, FAILURE);
    await release();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleName(form.button);
    expect(spinnerIn(button)).toBeNull();
    expect(button.querySelector('svg')).toBeInTheDocument();
  });

  it('stays until the success screen replaces the form', async () => {
    const { button, release } = await submit(form, form.success);
    await release();

    if (form.after) await screen.findByRole('heading', { name: form.after });
    else await screen.findByText('Check your email');
    // React leaves a removed node as it last was, so this is the button's final state.
    expect(button).not.toBeInTheDocument();
    expect(spinnerIn(button)).not.toBeNull();
  });
});
