// Helpers for generating variant rows from a product's options.

/** Same normalization as the API: order- and case-independent. */
export function optionKeyOf(optionValues) {
  if (!optionValues.length) return 'default';
  return optionValues
    .map(({ name, value }) => `${name.trim().toLowerCase()}=${value.trim().toLowerCase()}`)
    .sort()
    .join('|');
}

/** Every combination of option values: [[{ name, value }, …], …]. No options → [[]]. */
export function combinations(options) {
  return options.reduce(
    (rows, option) =>
      rows.flatMap((row) => option.values.map((value) => [...row, { name: option.name, value }])),
    [[]],
  );
}

/** Combinations that do not have a variant yet. */
export function missingCombinations(product) {
  const existing = new Set(product.variants.map((variant) => variant.optionKey));
  return combinations(product.options).filter((values) => !existing.has(optionKeyOf(values)));
}

function skuPart(text) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "linen-shirt" + Red/M -> "LINEN-SHIRT-RED-M" (max 40 characters). */
export function suggestSku(slug, optionValues) {
  const base = skuPart(slug).slice(0, 20).replace(/-+$/, '') || 'SKU';
  const suffix = optionValues
    .map((o) => skuPart(o.value))
    .filter(Boolean)
    .join('-');
  const sku = suffix ? `${base}-${suffix}` : base;
  return sku.slice(0, 40).replace(/-+$/, '').padEnd(3, '0');
}

export function describeOptions(optionValues) {
  return optionValues.length ? optionValues.map((o) => o.value).join(' / ') : 'Default';
}
