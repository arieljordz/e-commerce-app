import { useState } from 'react';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { CheckboxField, TextAreaField } from '../../components/ui/Fields.jsx';
import { flattenCategories, useAdminCategories } from './queries.js';
import { formErrorsOf } from '../../utils/formErrors.js';
import { toDetailsForm } from './productForm.js';
import { SaveIcon } from '../../components/ui/icons.js';

/** Name, URL, brand, description, tags and categories (create and edit). */
export function ProductDetailsForm({ product, submitLabel, onSubmit, pending, error, success }) {
  const [form, setForm] = useState(() => toDetailsForm(product));
  const categories = useAdminCategories();
  const options = flattenCategories(categories.data);
  const { fieldErrors, formError } = formErrorsOf(error);
  const formRef = useFocusInvalid(error);
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

  function toggleCategory(id) {
    setForm((f) => ({
      ...f,
      categoryIds: f.categoryIds.includes(id)
        ? f.categoryIds.filter((c) => c !== id)
        : [...f.categoryIds, id],
    }));
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
      }}
      className="@container space-y-4"
    >
      <FormAlert>{formError}</FormAlert>
      {success && <FormAlert tone="success">{success}</FormAlert>}
      {/* Short fields pair up once the form's own box is wide enough (≈36rem); the
          description and categories always span the full width. */}
      <div className="grid gap-4 @xl:grid-cols-2">
        <TextField
          label="Name"
          value={form.name}
          onChange={set('name')}
          maxLength={150}
          required
          error={fieldErrors.name}
        />
        <TextField
          label="Brand"
          value={form.brand}
          onChange={set('brand')}
          maxLength={60}
          error={fieldErrors.brand}
        />
        {product && (
          <TextField
            label="URL slug"
            value={form.slug}
            onChange={set('slug')}
            maxLength={160}
            disabled={!product.slugEditable}
            hint={
              product.slugEditable
                ? `Shown in the address: /products/${form.slug || '…'}`
                : 'The URL is fixed once a product has been published, so existing links keep working.'
            }
            error={fieldErrors.slug}
          />
        )}
        <TextField
          label="Tags"
          value={form.tags}
          onChange={set('tags')}
          hint="Comma-separated, used by search. Up to 20."
          error={fieldErrors.tags}
        />
      </div>
      <TextAreaField
        label="Description"
        rows={6}
        value={form.description}
        onChange={set('description')}
        maxLength={5000}
        hint="Plain text. Line breaks are kept."
        error={fieldErrors.description}
      />
      <fieldset aria-describedby={fieldErrors.categoryIds ? 'categories-error' : undefined}>
        <legend className="text-sm font-medium text-slate-800">Categories (1–5)</legend>
        {options.length ? (
          <div className="mt-2 grid gap-1 @sm:grid-cols-2 @3xl:grid-cols-3">
            {options.map((option) => (
              <CheckboxField
                key={option.id}
                label={`${option.label}${option.isActive ? '' : ' (hidden)'}`}
                checked={form.categoryIds.includes(option.id)}
                onChange={() => toggleCategory(option.id)}
              />
            ))}
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-600">
            {categories.isPending ? 'Loading categories…' : 'Create a category first.'}
          </p>
        )}
        {fieldErrors.categoryIds && (
          <p id="categories-error" className="mt-1 text-xs font-medium text-red-700">
            {fieldErrors.categoryIds}
          </p>
        )}
      </fieldset>
      <Button icon={SaveIcon} type="submit" loading={pending} loadingText="Saving…">
        {submitLabel}
      </Button>
    </form>
  );
}
