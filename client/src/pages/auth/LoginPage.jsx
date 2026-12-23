import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { Button } from '../../components/ui/Button.jsx';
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
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      const user = await login(form);
      navigate(safeRedirect(redirect, user), { replace: true });
    } catch (err) {
      setErrors(toFormErrors(err));
      setSubmitting(false);
    }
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

      <form onSubmit={handleSubmit} className="space-y-5">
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
    </div>
  );
}
