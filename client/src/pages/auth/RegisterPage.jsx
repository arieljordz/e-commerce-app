import { useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { toFormErrors } from '../../utils/formErrors.js';
import { safeRedirect } from '../../utils/safeRedirect.js';
import { InviteIcon } from '../../components/ui/icons.js';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect');
  const [form, setForm] = useState({ name: '', email: '', password: '', privacyConsent: false });
  const [errors, setErrors] = useState({ fieldErrors: {}, formError: null });
  const formRef = useFocusInvalid(errors);
  const consentErrorId = useId();
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      const user = await register(form);
      navigate(safeRedirect(redirect, user), { replace: true });
    } catch (err) {
      setErrors(toFormErrors(err));
      setSubmitting(false);
    }
  }

  const loginLink = redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Create an account</h1>
        <p className="text-sm text-slate-600">
          Already have one?{' '}
          <Link
            to={loginLink}
            className="font-medium text-fern underline underline-offset-4 hover:text-forest"
          >
            Sign in
          </Link>
        </p>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
        <FormAlert>{errors.formError}</FormAlert>
        <TextField
          label="Full name"
          autoComplete="name"
          required
          maxLength={100}
          value={form.name}
          onChange={update('name')}
          error={errors.fieldErrors.name}
        />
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
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          hint="At least 8 characters."
          value={form.password}
          onChange={update('password')}
          error={errors.fieldErrors.password}
        />
        <div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700 sm:min-h-0 sm:items-start">
            <input
              type="checkbox"
              required
              className="h-5 w-5 shrink-0 sm:mt-0.5"
              checked={form.privacyConsent}
              aria-invalid={errors.fieldErrors.privacyConsent ? true : undefined}
              aria-describedby={errors.fieldErrors.privacyConsent ? consentErrorId : undefined}
              onChange={(event) => setForm({ ...form, privacyConsent: event.target.checked })}
            />
            <span>
              I have read and agree to the{' '}
              <Link
                to="/privacy"
                className="text-fern underline underline-offset-4 hover:text-forest"
                target="_blank"
              >
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {errors.fieldErrors.privacyConsent && (
            <p id={consentErrorId} className="mt-1 text-xs font-medium text-red-700">
              {errors.fieldErrors.privacyConsent}
            </p>
          )}
        </div>
        <Button
          type="submit"
          size="lg"
          icon={InviteIcon}
          className="w-full"
          loading={submitting}
          loadingText="Creating account…"
          spinner
        >
          Create account
        </Button>
      </form>
    </div>
  );
}
