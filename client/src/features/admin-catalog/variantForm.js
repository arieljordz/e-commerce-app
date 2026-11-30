import { pesosToCentavos } from '../../utils/money.js';

/** Builds a PATCH body with only the fields that changed. Returns { body } or { error }. */
export function variantChanges(variant, form) {
  const price = pesosToCentavos(form.price);
  const compareAt = pesosToCentavos(form.compareAt);
  const threshold = Number(form.lowStockThreshold);
  if (!(price > 0)) return { error: 'Enter a price greater than zero, e.g. 499.00.' };
  if (Number.isNaN(compareAt)) return { error: 'Compare-at price must be an amount, e.g. 599.00.' };
  if (compareAt != null && compareAt <= price) {
    return { error: 'Compare-at price must be higher than the price.' };
  }
  if (!Number.isInteger(threshold) || threshold < 0) {
    return { error: 'Low-stock alert must be a whole number.' };
  }
  const body = {};
  const sku = form.sku.trim().toUpperCase();
  if (sku !== variant.sku) body.sku = sku;
  if (price !== variant.priceCentavos) body.priceCentavos = price;
  if (compareAt !== (variant.compareAtPriceCentavos ?? null))
    body.compareAtPriceCentavos = compareAt;
  if (threshold !== variant.lowStockThreshold) body.lowStockThreshold = threshold;
  if (form.isActive !== variant.isActive) body.isActive = form.isActive;
  return { body };
}
