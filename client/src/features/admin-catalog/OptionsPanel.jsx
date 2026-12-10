import { useState } from 'react';
import { setProductOptions } from '../../services/adminCatalogApi.js';
import { useProductMutation } from './useProductMutation.js';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Panel } from '../../components/ui/Fields.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { AddIcon, DeleteIcon, SaveIcon } from '../../components/ui/icons.js';

const MAX_OPTIONS = 3;

function toRows(options) {
  return options.map((option) => ({ name: option.name, values: option.values.join(', ') }));
}

function parseValues(text) {
  return text
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

/**
 * Option names and values (e.g. Size: S, M, L). Once variants exist, values
 * can only be added — the API enforces this too.
 */
export function OptionsPanel({ product }) {
  const locked = product.variants.length > 0;
  const [rows, setRows] = useState(() => toRows(product.options));
  const save = useProductMutation(product.id, (options) =>
    setProductOptions(product.id, { version: product.version, options }),
  );
  const { fieldErrors, formError } = formErrorsOf(save.error);
  const fieldError = Object.values(fieldErrors)[0];

  const update = (index, key, value) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  return (
    <Panel
      title="Options"
      description={
        locked
          ? 'Variants exist, so you can add new values but not rename or remove options or values.'
          : 'Leave empty for a product without choices. Add options such as Size or Color (up to 3).'
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            rows.map((row) => ({ name: row.name.trim(), values: parseValues(row.values) })),
          );
        }}
        className="space-y-3"
      >
        <FormAlert>{formError ?? fieldError}</FormAlert>
        {save.isSuccess && !save.isPending && <FormAlert tone="success">Options saved.</FormAlert>}
        {rows.map((row, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[180px_1fr_auto] sm:items-end">
            <TextField
              label={`Option ${index + 1} name`}
              value={row.name}
              disabled={locked && index < product.options.length}
              onChange={(e) => update(index, 'name', e.target.value)}
              maxLength={30}
              placeholder="Size"
            />
            <TextField
              label={`Option ${index + 1} values`}
              hint="Comma-separated"
              value={row.values}
              onChange={(e) => update(index, 'values', e.target.value)}
              placeholder="S, M, L"
            />
            {!locked && (
              <Button
                icon={DeleteIcon}
                variant="link"
                className="sm:mb-6"
                onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
              >
                Remove<span className="sr-only"> option {index + 1}</span>
              </Button>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {!locked && rows.length < MAX_OPTIONS && (
            <Button
              icon={AddIcon}
              variant="secondary"
              onClick={() => setRows((r) => [...r, { name: '', values: '' }])}
            >
              Add option
            </Button>
          )}
          <Button icon={SaveIcon} type="submit" loading={save.isPending} loadingText="Saving…">
            Save options
          </Button>
        </div>
      </form>
    </Panel>
  );
}
