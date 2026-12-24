import { useState } from 'react';
import { TextField } from '../../components/ui/TextField.jsx';
import { CheckboxField } from '../../components/ui/Fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { SaveIcon } from '../../components/ui/icons.js';

const EMPTY = {
  label: '',
  recipientName: '',
  phone: '',
  line1: '',
  line2: '',
  barangay: '',
  city: '',
  province: '',
  region: '',
  postalCode: '',
};

const FIELDS = [
  { name: 'recipientName', label: 'Recipient name', autoComplete: 'name', max: 100 },
  {
    name: 'phone',
    label: 'Mobile number',
    autoComplete: 'tel',
    type: 'tel',
    inputMode: 'tel',
    placeholder: '09171234567',
  },
  {
    name: 'line1',
    label: 'House no., street',
    autoComplete: 'address-line1',
    max: 150,
    wide: true,
  },
  {
    name: 'line2',
    label: 'Building, unit, landmark (optional)',
    autoComplete: 'address-line2',
    max: 150,
    optional: true,
    wide: true,
  },
  { name: 'barangay', label: 'Barangay', max: 100 },
  { name: 'city', label: 'City or municipality', autoComplete: 'address-level2', max: 100 },
  { name: 'province', label: 'Province', autoComplete: 'address-level1', max: 100 },
  { name: 'region', label: 'Region', max: 100, placeholder: 'e.g. NCR, Region IV-A' },
  {
    name: 'postalCode',
    label: 'Postal code',
    autoComplete: 'postal-code',
    inputMode: 'numeric',
    max: 4,
  },
  { name: 'label', label: 'Label (optional)', max: 30, optional: true, placeholder: 'Home' },
];

/** Add or edit a shipping address. The API validates and normalizes every field. */
export function AddressForm({
  address,
  mutation,
  onSaved,
  onCancel,
  submitLabel = 'Save address',
}) {
  const [form, setForm] = useState(() => ({
    ...EMPTY,
    ...Object.fromEntries(Object.entries(address ?? {}).map(([k, v]) => [k, v ?? ''])),
  }));
  const [makeDefault, setMakeDefault] = useState(false);
  const { fieldErrors, formError } = formErrorsOf(mutation.error);
  const formRef = useFocusInvalid(mutation.error);

  function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(FIELDS.map(({ name }) => [name, form[name].trim()]));
    if (address?.id) body.id = address.id;
    if (makeDefault) body.isDefault = true;
    mutation.mutate(body, { onSuccess: (saved) => onSaved?.(saved) });
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
      <FormAlert>{formError}</FormAlert>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <TextField
            key={field.name}
            label={field.label}
            className={field.wide ? 'sm:col-span-2' : undefined}
            type={field.type ?? 'text'}
            inputMode={field.inputMode}
            autoComplete={field.autoComplete ?? 'off'}
            placeholder={field.placeholder}
            maxLength={field.max}
            required={!field.optional}
            value={form[field.name]}
            onChange={(e) => setForm((f) => ({ ...f, [field.name]: e.target.value }))}
            error={fieldErrors[field.name]}
          />
        ))}
      </div>
      {!address?.isDefault && (
        <CheckboxField
          label="Use as my default address"
          checked={makeDefault}
          onChange={(e) => setMakeDefault(e.target.checked)}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={SaveIcon} type="submit" loading={mutation.isPending} loadingText="Saving…">
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** One-paragraph postal format used on cards, checkout and orders. */
export function AddressLines({ address }) {
  return (
    <address className="text-sm text-slate-700 not-italic">
      <span className="font-medium text-slate-900">{address.recipientName}</span> · {address.phone}
      <br />
      {[address.line1, address.line2].filter(Boolean).join(', ')}
      <br />
      {address.barangay}, {address.city}, {address.province} {address.postalCode}
    </address>
  );
}
