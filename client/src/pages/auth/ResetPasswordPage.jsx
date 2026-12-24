import { useState } from 'react';
import { Link } from 'react-router';
import { resetPassword } from '../../services/authApi.js';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { toFormErrors } from '../../utils/formErrors.js';
import { PasswordIcon } from '../../components/ui/icons.js';

/**
 * The reset token arrives in the URL fragment (#token=…), which is never sent to
 * servers. It is read once and removed from the address bar.
 */
function takeTokenFromHash() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (token) {
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }
  return token;
}

export function ResetPasswordPage() {
  const [token] = useState(takeTokenFromHash);
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState({ fieldErrors: {}, formError: null });
  const formRef = useFocusInvalid(errors);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setErrors({ fieldErrors: { confirm: 'Passwords do not match' }, formError: null });
      return;
    }
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      await resetPassword({ token, password: form.password });
      setDone(true);
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Reset link missing</h1>
        <p className="text-sm text-slate-600">
          Open the link from your email again, or request a new one.
        </p>
        <Link
          to="/forgot-password"
          className="inline-flex min-h-11 items-center text-sm font-medium underline sm:min-h-0"
        >
          Request a new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Password updated</h1>
        <FormAlert tone="success">
          Your password has been changed and you have been signed out on all devices.
        </FormAlert>
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center text-sm font-medium underline sm:min-h-0"
        >
          Sign in with your new password
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Choose a new password</h1>
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
        {/* Only render when there is an error: an array of empty children would still
            draw (and announce) an empty alert box. */}
        {errors.formError && (
          <FormAlert>
            {errors.formError}{' '}
            <Link
              to="/forgot-password"
              className="text-fern underline underline-offset-4 hover:text-forest"
            >
              Request a new link
            </Link>
          </FormAlert>
        )}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          hint="At least 8 characters."
          value={form.password}
          onChange={(event) => setForm({ ...form, password: event.target.value })}
          error={errors.fieldErrors.password}
        />
        <PasswordField
          label="Repeat new password"
          toggleLabel="repeated password"
          autoComplete="new-password"
          required
          value={form.confirm}
          onChange={(event) => setForm({ ...form, confirm: event.target.value })}
          error={errors.fieldErrors.confirm}
        />
        <Button
          type="submit"
          size="lg"
          icon={PasswordIcon}
          className="w-full"
          loading={submitting}
          loadingText="Saving…"
          spinner
        >
          Save new password
        </Button>
      </form>
    </div>
  );
}
