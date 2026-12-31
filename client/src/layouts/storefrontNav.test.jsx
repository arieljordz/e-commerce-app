import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import { customerUser, mockSession, renderApp } from '../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

async function activeHeaderLinks(path) {
  mockSession(customerUser);
  renderApp(path);
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  await within(nav).findByTitle('Account');
  return within(nav)
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.title || link.textContent.trim());
}

describe('install button', () => {
  it('joins the main menu once the browser offers installation', async () => {
    mockSession(customerUser);
    renderApp('/account');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
    });
    expect(within(nav).getByRole('button', { name: 'Install app' })).toBeInTheDocument();
  });
});

describe('storefront header highlighting', () => {
  it.each([
    ['/account/wishlist', 'Wishlist'],
    ['/account/notifications', 'Notifications'],
    ['/account/orders', 'Account'],
    ['/account', 'Account'],
  ])('on %s highlights only %s', async (path, expected) => {
    expect(await activeHeaderLinks(path)).toEqual([expected]);
  });
});
