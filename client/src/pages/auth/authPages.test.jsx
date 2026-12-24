import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('LoginPage', () => {
  it('signs in and continues to the page the user wanted', async () => {
    const calls = mockSession(null, {
      'POST /auth/login': [200, { data: { user: customerUser } }],
    });
    const router = renderApp('/login?redirect=%2Faccount%2Fsecurity');

    await screen.findByRole('heading', { name: 'Sign in' });
    fill('Email', 'juan@example.com');
    fill('Password', 'secret password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Password' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account/security');
    expect(calls.find((c) => c.key === 'POST /auth/login').body).toEqual({
      email: 'juan@example.com',
      password: 'secret password',
    });
  });

  it('hints the email format and lets the user show and hide the password', async () => {
    mockSession(null);
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(screen.getByLabelText('Email')).toHaveAttribute('placeholder', 'you@example.com');

    const password = screen.getByLabelText('Password');
    const toggle = screen.getByRole('button', { name: 'Show password' });
    expect(password).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggle);
    expect(password).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(toggle);
    expect(password).toHaveAttribute('type', 'password');
  });

  it('ignores an off-site redirect target', async () => {
    mockSession(null, { 'POST /auth/login': [200, { data: { user: customerUser } }] });
    const router = renderApp('/login?redirect=%2F%2Fevil.example');

    await screen.findByRole('heading', { name: 'Sign in' });
    fill('Email', 'juan@example.com');
    fill('Password', 'secret password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await screen.findByRole('heading', { name: 'Profile' });
    expect(router.state.location.pathname).toBe('/account');
  });

  it('shows the server message when credentials are wrong', async () => {
    mockSession(null, {
      'POST /auth/login': [
        401,
        { error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password' } },
      ],
    });
    renderApp('/login');

    await screen.findByRole('heading', { name: 'Sign in' });
    fill('Email', 'juan@example.com');
    fill('Password', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });
});

describe('Email format hint', () => {
  it.each(['/register', '/forgot-password'])('shows on %s', async (path) => {
    mockSession(null);
    renderApp(path);
    expect(await screen.findByLabelText('Email')).toHaveAttribute('placeholder', 'you@example.com');
  });
});

describe('RegisterPage', () => {
  it('lets the user show the password they are choosing', async () => {
    mockSession(null);
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create an account' });
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
  });

  it('shows a server field error next to the field', async () => {
    mockSession(null, {
      'POST /auth/register': [
        409,
        {
          error: {
            code: 'EMAIL_TAKEN',
            message: 'An account with this email already exists',
            details: [{ path: 'email', message: 'An account with this email already exists' }],
          },
        },
      ],
    });
    renderApp('/register');

    await screen.findByRole('heading', { name: 'Create an account' });
    fill('Full name', 'Juan');
    fill('Email', 'juan@example.com');
    fill('Password', 'long enough password');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    const email = await screen.findByLabelText('Email');
    await vi.waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(email).toHaveAccessibleDescription('An account with this email already exists');
    await vi.waitFor(() => expect(email).toHaveFocus());
  });

  it('ties a missing privacy consent to its checkbox', async () => {
    mockSession(null, {
      'POST /auth/register': [
        400,
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Check the form',
            details: [{ path: 'privacyConsent', message: 'Please agree to continue' }],
          },
        },
      ],
    });
    renderApp('/register');
    await screen.findByRole('heading', { name: 'Create an account' });
    fireEvent.submit(screen.getByLabelText('Email').closest('form'));
    const consent = screen.getByRole('checkbox');
    await vi.waitFor(() => expect(consent).toHaveFocus());
    expect(consent).toHaveAccessibleDescription('Please agree to continue');
  });
});

describe('ResetPasswordPage', () => {
  it('reads the token from the URL fragment, removes it and submits it', async () => {
    const calls = mockSession(null, { 'POST /auth/reset-password': [204] });
    window.history.replaceState(null, '', '/reset-password#token=abcdefghijklmnopqrstuvwxyz');
    renderApp('/reset-password');

    await screen.findByRole('heading', { name: 'Choose a new password' });
    expect(window.location.hash).toBe('');

    fill('New password', 'a new password');
    fill('Repeat new password', 'a new password');
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));

    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeInTheDocument();
    expect(calls.find((c) => c.key === 'POST /auth/reset-password').body).toEqual({
      token: 'abcdefghijklmnopqrstuvwxyz',
      password: 'a new password',
    });
  });

  it('lets the user show each new password field separately', async () => {
    mockSession(null);
    window.history.replaceState(null, '', '/reset-password#token=abcdefghijklmnopqrstuvwxyz');
    renderApp('/reset-password');
    await screen.findByRole('heading', { name: 'Choose a new password' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show repeated password' }));
    expect(screen.getByLabelText('Repeat new password')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Show new password' }));
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'text');
  });

  it('explains what to do when the link has no token', async () => {
    mockSession(null);
    renderApp('/reset-password');

    expect(await screen.findByRole('heading', { name: 'Reset link missing' })).toBeInTheDocument();
  });
});
