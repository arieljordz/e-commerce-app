import { useState } from 'react';
import { Link } from 'react-router';
import { requestPasswordReset } from '../../services/authApi.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { toFormErrors } from '../../utils/formErrors.js';
import { BackIcon, ICON_SM, MailIcon } from '../../components/ui/icons.js';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({ fieldErrors: {}, formError: null });
  const formRef = useFocusInvalid(errors);
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      setSentMessage(await requestPasswordReset({ email }));
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Reset your password</h1>
        <p className="text-sm text-slate-600">
          Enter your email and we&apos;ll send you a link to choose a new password.
        </p>
      </div>

      {sentMessage ? (
        <div className="space-y-5">
          <FormAlert tone="success">{sentMessage}</FormAlert>
          <p className="text-sm text-slate-600">The link expires in 30 minutes.</p>
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-fern sm:min-h-0 underline underline-offset-4 hover:text-forest"
          >
            <BackIcon size={ICON_SM} className="shrink-0" />
            Back to sign in
          </Link>
        </div>
      ) : (
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
          <FormAlert>{errors.formError}</FormAlert>
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.fieldErrors.email}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center gap-1 text-sm text-fern sm:min-h-0 underline underline-offset-4 hover:text-forest"
            >
              <BackIcon size={ICON_SM} className="shrink-0" />
              Back to sign in
            </Link>
            <Button
              type="submit"
              icon={MailIcon}
              loading={submitting}
              loadingText="Sending…"
              spinner
            >
              Send reset link
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
