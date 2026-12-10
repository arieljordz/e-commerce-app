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
        <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
        <p className="text-sm text-slate-600">
          New here?{' '}
          <Link to={withRedirect('/register')} className="font-medium underline">
            Create an account
          </Link>
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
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
        <div className="flex items-center justify-between">
          <Link to="/forgot-password" className="text-sm underline">
            Forgot password?
          </Link>
          <Button type="submit" icon={SignInIcon} loading={submitting} loadingText="Signing in…">
            Sign in
          </Button>
        </div>
      </form>
    </div>
  );
}
