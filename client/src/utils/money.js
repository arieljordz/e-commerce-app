// Money is integer centavos everywhere (₱125.50 === 12550). The client only
// formats amounts and converts what an admin types; it never computes totals.

const formatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
});

/** 12550 -> "₱125.50" */
export function formatPHP(centavos) {
  if (!Number.isSafeInteger(centavos)) return '';
  return formatter.format(centavos / 100);
}

/** Whole percent saved against the compare-at price, rounded down so it never overstates. */
export function percentOff(centavos, compareAtCentavos) {
  if (centavos == null || compareAtCentavos == null || compareAtCentavos <= centavos) return 0;
  return Math.floor(((compareAtCentavos - centavos) * 100) / compareAtCentavos);
}

/** A product's price range: "₱499.00" or "₱499.00 – ₱999.00". */
export function formatPriceRange(minCentavos, maxCentavos) {
  if (minCentavos == null) return '';
  if (maxCentavos == null || maxCentavos === minCentavos) return formatPHP(minCentavos);
  return `${formatPHP(minCentavos)} – ${formatPHP(maxCentavos)}`;
}

/**
 * Parses what an admin typed ("1,250.5", "₱99") into centavos using string
 * arithmetic only. Returns null for empty input and NaN for invalid input.
 */
export function pesosToCentavos(input) {
  const text = String(input ?? '')
    .replace(/[₱,\s]/g, '')
    .trim();
  if (text === '') return null;
  const match = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(text);
  if (!match) return Number.NaN;
  const [, pesos, fraction = ''] = match;
  return Number(pesos) * 100 + Number(fraction.padEnd(2, '0'));
}

/** 12550 -> "125.50", for prefilling a peso input. */
export function centavosToPesosInput(centavos) {
  if (centavos == null) return '';
  const whole = Math.floor(centavos / 100);
  const fraction = String(centavos % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}
