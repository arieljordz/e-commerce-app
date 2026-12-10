// Money helpers. All amounts are integer centavos (PHP 125.50 === 12550).
// Never use floating-point arithmetic for currency.

export const CURRENCY = 'PHP';

export function assertCentavos(value, label = 'amount') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative integer number of centavos`);
  }
  return value;
}

export function sumCentavos(...amounts) {
  return amounts.reduce((total, amount) => total + assertCentavos(amount), 0);
}

export function multiplyCentavos(unitCentavos, quantity) {
  assertCentavos(unitCentavos, 'unit price');
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new TypeError('quantity must be a non-negative integer');
  }
  const result = unitCentavos * quantity;
  if (!Number.isSafeInteger(result)) throw new RangeError('amount overflow');
  return result;
}

/**
 * Applies a rate in basis points (1% = 100 bp) to an amount, rounding half up
 * using integer arithmetic only. e.g. 10% of 12345 -> applyBasisPoints(12345, 1000) === 1235
 */
export function applyBasisPoints(amountCentavos, basisPoints) {
  assertCentavos(amountCentavos);
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
    throw new TypeError('basisPoints must be an integer between 0 and 10000');
  }
  return Math.floor((amountCentavos * basisPoints + 5_000) / 10_000);
}

/**
 * Parses a peso string such as "125", "125.5" or "1,250.50" into centavos
 * without going through floating point. Throws on more than 2 decimal places.
 */
export function parsePesos(input) {
  const text = String(input).trim().replace(/,/g, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new TypeError(`Invalid peso amount: "${input}"`);
  const [, pesos, fraction = ''] = match;
  const centavos = Number(pesos) * 100 + Number(fraction.padEnd(2, '0'));
  return assertCentavos(centavos);
}

/**
 * Formats centavos for people to read, matching the client's formatPHP:
 * 12550 -> "₱125.50", 100000000 -> "₱1,000,000.00". Integer arithmetic only.
 * Returns '' for anything that is not a safe integer so a message never
 * crashes the request that builds it.
 */
export function formatPHP(centavos) {
  if (!Number.isSafeInteger(centavos)) return '';
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const pesos = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = String(abs % 100).padStart(2, '0');
  return `${sign}₱${pesos}.${fraction}`;
}
