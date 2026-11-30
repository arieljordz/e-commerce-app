import { useState } from 'react';
import { createVariants, updateVariant } from '../../services/adminCatalogApi.js';
import { useProductMutation } from './useProductMutation.js';
import { variantChanges } from './variantForm.js';
import { StockAdjustForm } from './StockAdjustForm.jsx';
import { describeOptions, missingCombinations, optionKeyOf, suggestSku } from './variantMatrix.js';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Panel } from '../../components/ui/Fields.jsx';
import { centavosToPesosInput, formatPHP, pesosToCentavos } from '../../utils/money.js';

const cell =
  'w-full min-w-0 rounded-md border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-50';

function fromVariant(variant) {
  return {
    sku: variant.sku,
    price: centavosToPesosInput(variant.priceCentavos),
    compareAt: centavosToPesosInput(variant.compareAtPriceCentavos),
    lowStockThreshold: String(variant.lowStockThreshold),
    isActive: variant.isActive,
  };
}

function VariantRow({ product, variant }) {
  const [form, setForm] = useState(() => fromVariant(variant));
  const [localError, setLocalError] = useState(null);
  const [adjusting, setAdjusting] = useState(false);
  const save = useProductMutation(product.id, (body) => updateVariant(variant.id, body), {
    returnsProduct: false,
  });
  const label = describeOptions(variant.optionValues);
  const set = (key) => (event) =>
    setForm((f) => ({
      ...f,
      [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value,
    }));

  function submit() {
    const { body, error } = variantChanges(variant, form);
    setLocalError(error ?? null);
    if (error || !Object.keys(body).length) return;
    save.mutate(body);
  }

  const error = localError ?? save.error?.message;
  return (
    <>
      <tr className="align-top">
        <th scope="row" className="px-2 py-2 text-left font-medium whitespace-nowrap">
          {label}
        </th>
        <td className="px-2 py-2">
          <input
            aria-label={`SKU for ${label}`}
            className={cell}
            value={form.sku}
            onChange={set('sku')}
            disabled={variant.hasBeenOrdered}
            title={variant.hasBeenOrdered ? 'Locked: this variant has been ordered' : undefined}
          />
        </td>
        <td className="px-2 py-2">
          <input
            aria-label={`Price for ${label} (₱)`}
            inputMode="decimal"
            className={cell}
            value={form.price}
            onChange={set('price')}
          />
        </td>
        <td className="px-2 py-2">
          <input
            aria-label={`Compare-at price for ${label} (₱)`}
            inputMode="decimal"
            className={cell}
            value={form.compareAt}
            onChange={set('compareAt')}
          />
        </td>
        <td className="px-2 py-2 text-right whitespace-nowrap">
          <span className="tabular-nums">{variant.stockOnHand}</span>{' '}
          <Button
            variant="link"
            className="ml-1 text-xs"
            aria-expanded={adjusting}
            onClick={() => setAdjusting((open) => !open)}
          >
            Adjust<span className="sr-only"> stock for {label}</span>
          </Button>
        </td>
        <td className="px-2 py-2">
          <input
            aria-label={`Low-stock alert for ${label}`}
            inputMode="numeric"
            className={cell}
            value={form.lowStockThreshold}
            onChange={set('lowStockThreshold')}
          />
        </td>
        <td className="px-2 py-2 text-center">
          <input
            type="checkbox"
            aria-label={`${label} is active`}
            checked={form.isActive}
            onChange={set('isActive')}
            className="h-4 w-4"
          />
        </td>
        <td className="px-2 py-2">
          <Button
            variant="secondary"
            className="px-3 py-1"
            loading={save.isPending}
            onClick={submit}
          >
            Save<span className="sr-only"> {label}</span>
          </Button>
        </td>
      </tr>
      {adjusting && (
        <tr>
          <td colSpan={8} className="px-2 pb-3">
            <StockAdjustForm
              productId={product.id}
              variant={variant}
              label={label}
              onDone={() => setAdjusting(false)}
            />
          </td>
        </tr>
      )}
      {error && (
        <tr>
          <td colSpan={8} className="px-2 pb-2">
            <FormAlert>{error}</FormAlert>
          </td>
        </tr>
      )}
    </>
  );
}

function NewVariantsForm({ product, missing }) {
  const [rows, setRows] = useState(() =>
    missing.map((optionValues) => ({
      key: optionKeyOf(optionValues),
      optionValues,
      include: true,
      sku: suggestSku(product.slug, optionValues),
      price: '',
      stock: '0',
    })),
  );
  const [localError, setLocalError] = useState(null);
  const create = useProductMutation(
    product.id,
    (variants) => createVariants(product.id, variants),
    {
      returnsProduct: false,
    },
  );
  const update = (key, field, value) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );

  function submit(event) {
    event.preventDefault();
    const chosen = rows.filter((row) => row.include);
    if (!chosen.length) return setLocalError('Select at least one variant to create.');
    const variants = [];
    for (const row of chosen) {
      const price = pesosToCentavos(row.price);
      const stock = Number(row.stock);
      const name = describeOptions(row.optionValues);
      if (!(price > 0)) return setLocalError(`Enter a price for ${name}.`);
      if (!Number.isInteger(stock) || stock < 0) {
        return setLocalError(`Opening stock for ${name} must be a whole number.`);
      }
      variants.push({
        optionValues: row.optionValues,
        sku: row.sku.trim().toUpperCase(),
        priceCentavos: price,
        initialStock: stock,
      });
    }
    setLocalError(null);
    create.mutate(variants);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <h3 className="text-sm font-semibold">Add variants</h3>
      <FormAlert>{localError ?? create.error?.message}</FormAlert>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-600">
            <tr>
              <th scope="col" className="px-2 py-1">
                Create
              </th>
              <th scope="col" className="px-2 py-1">
                Variant
              </th>
              <th scope="col" className="px-2 py-1">
                SKU
              </th>
              <th scope="col" className="px-2 py-1">
                Price (₱)
              </th>
              <th scope="col" className="px-2 py-1">
                Opening stock
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const name = describeOptions(row.optionValues);
              return (
                <tr key={row.key}>
                  <td className="px-2 py-1">
                    <input
                      type="checkbox"
                      aria-label={`Create ${name}`}
                      checked={row.include}
                      onChange={(e) => update(row.key, 'include', e.target.checked)}
                      className="h-4 w-4"
                    />
                  </td>
                  <td className="px-2 py-1 whitespace-nowrap">{name}</td>
                  <td className="px-2 py-1">
                    <input
                      aria-label={`SKU for new ${name}`}
                      className={cell}
                      value={row.sku}
                      onChange={(e) => update(row.key, 'sku', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <input
                      aria-label={`Price for new ${name} (₱)`}
                      inputMode="decimal"
                      placeholder="0.00"
                      className={cell}
                      value={row.price}
                      onChange={(e) => update(row.key, 'price', e.target.value)}
                    />
                  </td>
                  <td className="px-2 py-1">
                    <input
                      aria-label={`Opening stock for new ${name}`}
                      inputMode="numeric"
                      className={cell}
                      value={row.stock}
                      onChange={(e) => update(row.key, 'stock', e.target.value)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Opening stock is recorded in the inventory history. Change stock later with “Adjust” on a
        variant.
      </p>
      <Button type="submit" loading={create.isPending} loadingText="Creating…">
        Create variants
      </Button>
    </form>
  );
}

export function VariantsPanel({ product }) {
  const missing = missingCombinations(product);
  const optionsIncomplete = product.options.some((option) => !option.values.length);
  return (
    <Panel
      title="Variants and pricing"
      description={
        product.options.length
          ? 'One variant per combination of options, each with its own SKU, price and stock.'
          : 'This product has no options, so it has a single variant.'
      }
    >
      {product.variants.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-600">
              <tr>
                <th scope="col" className="px-2 py-1">
                  Variant
                </th>
                <th scope="col" className="px-2 py-1">
                  SKU
                </th>
                <th scope="col" className="px-2 py-1">
                  Price (₱)
                </th>
                <th scope="col" className="px-2 py-1">
                  Compare-at (₱)
                </th>
                <th scope="col" className="px-2 py-1 text-right">
                  Stock
                </th>
                <th scope="col" className="px-2 py-1">
                  Low-stock alert
                </th>
                <th scope="col" className="px-2 py-1">
                  Active
                </th>
                <th scope="col" className="px-2 py-1">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {product.variants.map((variant) => (
                // Keyed on the saved values so the row resets after a save.
                <VariantRow
                  key={`${variant.id}-${variant.sku}-${variant.priceCentavos}-${variant.compareAtPriceCentavos}-${variant.isActive}-${variant.lowStockThreshold}`}
                  product={product}
                  variant={variant}
                />
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">
            Current price range: {formatPHP(product.priceMinCentavos) || '—'}
            {product.priceMaxCentavos !== product.priceMinCentavos &&
              ` – ${formatPHP(product.priceMaxCentavos)}`}
          </p>
        </div>
      )}
      {!optionsIncomplete && missing.length > 0 && (
        <NewVariantsForm
          key={missing.map(optionKeyOf).join(',')}
          product={product}
          missing={missing}
        />
      )}
      {product.variants.length === 0 && missing.length === 0 && (
        <p className="text-sm text-slate-600">Save the options first.</p>
      )}
    </Panel>
  );
}
