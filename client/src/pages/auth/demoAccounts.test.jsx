import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';
import { DEMO_ACCOUNTS } from '../../config/demoAccounts.js';

// A list of its own, so these tests still pass once the real one is emptied for launch.
vi.mock('../../config/demoAccounts.js', () => ({ DEMO_ACCOUNTS: [] }));

const PANEL_TITLE = 'Just exploring? Use a test account';

beforeEach(() => {
  DEMO_ACCOUNTS.push(
    { role: 'Customer', email: 'customer@demo.test', password: 'customer-pass' },
    { role: 'Admin', email: 'admin@demo.test', password: 'admin-pass' },
  );
});

afterEach(() => {
  DEMO_ACCOUNTS.length = 0;
  vi.unstubAllGlobals();
});

async function openPanel() {
  const summary = await screen.findByText(PANEL_TITLE);
  fireEvent.click(summary);
  return summary.closest('details');
}

describe('Test accounts on the login page', () => {
  it('starts closed and lists every account when opened', async () => {
    mockSession(null);
    renderApp('/login');
    const summary = await screen.findByText(PANEL_TITLE);
    expect(summary.closest('details')).not.toHaveAttribute('open');

    expect(await openPanel()).toHaveAttribute('open');
    expect(screen.getByText(/Everyone shares these accounts/)).toBeVisible();
    for (const { role, email, password } of DEMO_ACCOUNTS) {
      expect(screen.getByText(email)).toBeVisible();
      expect(screen.getByText(password)).toBeVisible();
      expect(screen.getByRole('button', { name: `Sign in as ${role}` })).toBeEnabled();
    }
  });

  it.each([
    ['Customer', customerUser, '/account'],
    ['Admin', adminUser, '/admin'],
  ])('signs in as %s through the normal login', async (role, user, landing) => {
    const calls = mockSession(null, { 'POST /auth/login': [200, { data: { user } }] });
    const router = renderApp('/login');
    await openPanel();
    fireEvent.click(screen.getByRole('button', { name: `Sign in as ${role}` }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe(landing));
    const { email, password } = DEMO_ACCOUNTS.find((account) => account.role === role);
    expect(calls.find((c) => c.key === 'POST /auth/login').body).toEqual({ email, password });
  });

  it('disables the buttons while signing in, then shows the error and allows a retry', async () => {
    mockSession(null, {
      'POST /auth/login': [
        401,
        { error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password' } },
      ],
    });
    renderApp('/login');
    const panel = await openPanel();
    const button = screen.getByRole('button', { name: 'Sign in as Customer' });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sign in as Admin' })).toBeDisabled();

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
    expect(panel).toHaveAttribute('open');
    expect(button).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('is absent when the list is empty', async () => {
    DEMO_ACCOUNTS.length = 0;
    mockSession(null);
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(screen.queryByText(PANEL_TITLE)).not.toBeInTheDocument();
  });
});
