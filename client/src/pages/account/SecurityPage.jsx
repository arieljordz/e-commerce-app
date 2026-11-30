import { useState } from 'react';
import { changePassword } from '../../services/authApi.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { toFormErrors } from '../../utils/formErrors.js';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

export function SecurityPage() {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({ fieldErrors: {}, formError: null });
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  const update = (field) => (event) => {
    setSaved(false);
    setForm({ ...form, [field]: event.target.value });
  };

  async function handleSubmit(event) {
    event.preventDefault();
    if (form.newPassword !== form.confirm) {
      setErrors({ fieldErrors: { confirm: 'Passwords do not match' }, formError: null });
      return;
    }
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      await changePassword(form);
      setForm(EMPTY);
      setSaved(true);
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Password</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormAlert>{errors.formError}</FormAlert>
        {saved && (
          <FormAlert tone="success">
            Password changed. You have been signed out on your other devices.
          </FormAlert>
        )}
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          value={form.currentPassword}
          onChange={update('currentPassword')}
          error={errors.fieldErrors.currentPassword}
        />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          hint="At least 8 characters."
          value={form.newPassword}
          onChange={update('newPassword')}
          error={errors.fieldErrors.newPassword}
        />
        <TextField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          required
          value={form.confirm}
          onChange={update('confirm')}
          error={errors.fieldErrors.confirm}
        />
        <Button type="submit" loading={submitting} loadingText="Saving…">
          Change password
        </Button>
      </form>
    </div>
  );
}
