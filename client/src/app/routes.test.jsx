import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

const heading = (name) => screen.findByRole('heading', { level: 1, name });

describe('routing and guards', () => {
  it('shows the storefront to guests with sign-in links', async () => {
    mockSession(null);
    renderApp('/');

    expect(await heading('Everyday finds, delivered nationwide.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toBeInTheDocument();
  });

  it.each(['/account', '/account/security', '/admin'])(
    'sends guests from %s to sign in, remembering where they were going',
    async (path) => {
      mockSession(null);
      const router = renderApp(path);

      expect(await heading('Sign in')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
      expect(router.state.location.search).toBe(`?redirect=${encodeURIComponent(path)}`);
    },
  );

  it('shows the account area to a signed-in customer', async () => {
    mockSession(customerUser);
    renderApp('/account');

    expect(await heading('Profile')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('hides the admin area from customers', async () => {
    mockSession(customerUser);
    renderApp('/admin');

    expect(await heading('Page not found')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('shows the admin dashboard to admins', async () => {
    mockSession(adminUser);
    renderApp('/admin');

    expect(await heading('Dashboard')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByText(adminUser.email)).toBeInTheDocument();
  });

  it('sends signed-in users away from the sign-in page', async () => {
    mockSession(customerUser);
    const router = renderApp('/login');

    expect(await heading('Profile')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account');
  });

  it.each([
    ['a customer', customerUser, '/account'],
    ['an admin', adminUser, '/admin'],
  ])('takes %s who signs out to the home page', async (_who, user, path) => {
    mockSession(user, { 'POST /auth/logout': [204] });
    const router = renderApp(path);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(await heading('Everyday finds, delivered nationwide.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it.each(['/nope', '/admin/nope'])('shows not found for %s', async (path) => {
    mockSession(adminUser);
    renderApp(path);

    expect(await heading('Page not found')).toBeInTheDocument();
  });
});
