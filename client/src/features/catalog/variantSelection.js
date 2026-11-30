// Pure helpers for choosing a variant on the product page.
// selection: { [optionName]: value } — may be partial.

function matches(variant, selection) {
  return Object.entries(selection).every(([name, value]) =>
    variant.optionValues.some((option) => option.name === name && option.value === value),
  );
}

/** The variant for a complete selection, or null. A simple product has one variant. */
export function findVariant(product, selection) {
  if (!product.options.length) return product.variants[0] ?? null;
  if (product.options.some((option) => !selection[option.name])) return null;
  return product.variants.find((variant) => matches(variant, selection)) ?? null;
}

/**
 * State of one option value given the other current choices:
 * 'unavailable' — no variant offers this combination (the button is disabled);
 * 'sold_out' — it exists but is out of stock; 'available' otherwise.
 */
export function optionValueState(product, selection, optionName, value) {
  const candidate = { ...selection, [optionName]: value };
  const variants = product.variants.filter((variant) => matches(variant, candidate));
  if (!variants.length) return 'unavailable';
  return variants.some((variant) => variant.available) ? 'available' : 'sold_out';
}

/**
 * Initial selection: the first available variant's values (or the first
 * variant's), so the page shows a real price immediately.
 */
export function defaultSelection(product) {
  const variant = product.variants.find((v) => v.available) ?? product.variants[0];
  if (!variant || !product.options.length) return {};
  return Object.fromEntries(variant.optionValues.map(({ name, value }) => [name, value]));
}

/**
 * Applies a click on an option value. If the resulting combination does not
 * exist, the other options are reset to a combination that does.
 */
export function selectValue(product, selection, optionName, value) {
  const next = { ...selection, [optionName]: value };
  if (findVariant(product, next)) return next;
  const fallback =
    product.variants.find((v) => v.available && matches(v, { [optionName]: value })) ??
    product.variants.find((v) => matches(v, { [optionName]: value }));
  if (!fallback) return next;
  return Object.fromEntries(fallback.optionValues.map((o) => [o.name, o.value]));
}
