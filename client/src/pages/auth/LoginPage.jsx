import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext.js';
import { DemoAccountsPanel } from '../../features/auth/DemoAccountsPanel.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { toFormErrors } from '../../utils/formErrors.js';
import { safeRedirect } from '../../utils/safeRedirect.js';
import { SignInIcon } from '../../components/ui/icons.js';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect');
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({ fieldErrors: {}, formError: null });
  const formRef = useFocusInvalid(errors);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  /** Signs in and moves on; on failure shows the error and returns false. */
  async function signIn(credentials) {
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      const user = await login(credentials);
      navigate(safeRedirect(redirect, user), { replace: true });
      return true;
    } catch (err) {
      setErrors(toFormErrors(err));
      setSubmitting(false);
      return false;
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    signIn(form);
  }

  async function handleDemoSignIn(credentials) {
    // The error shows at the top of the form, which can be off screen from the panel.
    if (!(await signIn(credentials))) formRef.current?.scrollIntoView?.();
  }

  const withRedirect = (path) =>
    redirect ? `${path}?redirect=${encodeURIComponent(redirect)}` : path;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Sign in</h1>
        <p className="text-sm text-slate-600">
          New here?{' '}
          <Link
            to={withRedirect('/register')}
            className="font-medium text-fern underline underline-offset-4 hover:text-forest"
          >
            Create an account
          </Link>
        </p>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
        <FormAlert>{errors.formError}</FormAlert>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          value={form.email}
          onChange={update('email')}
          error={errors.fieldErrors.email}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          value={form.password}
          onChange={update('password')}
          error={errors.fieldErrors.password}
        />
        <Button
          type="submit"
          size="lg"
          icon={SignInIcon}
          className="w-full"
          loading={submitting}
          loadingText="Signing in…"
          spinner
        >
          Sign in
        </Button>
        <p className="text-center">
          <Link
            to="/forgot-password"
            className="inline-flex min-h-11 items-center text-sm text-fern underline underline-offset-4 hover:text-forest"
          >
            Forgot password?
          </Link>
        </p>
      </form>

      <DemoAccountsPanel onSignIn={handleDemoSignIn} disabled={submitting} />
    </div>
  );
}
