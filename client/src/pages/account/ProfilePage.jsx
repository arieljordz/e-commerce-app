import { useState } from 'react';
import { useAuth } from '../../features/auth/AuthContext.js';
import { updateProfile } from '../../services/authApi.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { toFormErrors } from '../../utils/formErrors.js';
import { SaveIcon } from '../../components/ui/icons.js';

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ name: user.name, phone: user.phone ?? '' });
  const [errors, setErrors] = useState({ fieldErrors: {}, formError: null });
  const formRef = useFocusInvalid(errors);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  const update = (field) => (event) => {
    setSaved(false);
    setForm({ ...form, [field]: event.target.value });
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({ fieldErrors: {}, formError: null });
    try {
      const updated = await updateProfile(form);
      setUser(updated);
      setForm({ name: updated.name, phone: updated.phone ?? '' });
      setSaved(true);
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Profile</h1>
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="space-y-5 sm:rounded-xl sm:border sm:border-slate-200 sm:p-6"
      >
        <FormAlert>{errors.formError}</FormAlert>
        {saved && <FormAlert tone="success">Profile saved.</FormAlert>}
        <TextField label="Email" type="email" value={user.email} disabled readOnly />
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
          label="Mobile number"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          placeholder="09171234567"
          hint="Optional. Used for delivery updates."
          value={form.phone}
          onChange={update('phone')}
          error={errors.fieldErrors.phone}
        />
        <Button icon={SaveIcon} type="submit" loading={submitting} loadingText="Saving…">
          Save changes
        </Button>
      </form>
    </div>
  );
}
