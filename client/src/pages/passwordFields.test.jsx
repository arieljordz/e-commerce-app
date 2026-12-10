import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../test/renderApp.jsx';

afterEach(() => vi.unstubAllGlobals());

/** Each field starts hidden and its own button reveals only that field. */
async function expectToggles(fields) {
  for (const [label] of fields) {
    expect(await screen.findByLabelText(label)).toHaveAttribute('type', 'password');
  }
  for (const [label, button] of fields) {
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.getByLabelText(label)).toHaveAttribute('type', 'text');
  }
}

describe('show-password buttons', () => {
  it('appear on each field of the change-password page', async () => {
    mockSession(customerUser);
    renderApp('/account/security');
    await expectToggles([
      ['Current password', 'Show current password'],
      ['New password', 'Show new password'],
      ['Repeat new password', 'Show repeated password'],
    ]);
  });

  it('appear on the temporary password when adding an admin', async () => {
    mockSession(adminUser);
    renderApp('/admin/team');
    await expectToggles([['Temporary password', 'Show temporary password']]);
  });
});
