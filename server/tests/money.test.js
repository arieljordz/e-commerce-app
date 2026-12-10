import { describe, expect, it } from 'vitest';
import {
  applyBasisPoints,
  assertCentavos,
  formatPHP,
  multiplyCentavos,
  parsePesos,
  sumCentavos,
} from '../src/utils/money.js';

describe('money', () => {
  it('rejects non-integer, negative and unsafe amounts', () => {
    expect(() => assertCentavos(12.5)).toThrow(TypeError);
    expect(() => assertCentavos(-1)).toThrow(TypeError);
    expect(() => assertCentavos(Number.MAX_SAFE_INTEGER + 1)).toThrow(TypeError);
    expect(assertCentavos(0)).toBe(0);
  });

  it('sums and multiplies integer centavos', () => {
    expect(sumCentavos(12550, 4950, 0)).toBe(17500);
    expect(multiplyCentavos(12550, 3)).toBe(37650);
    expect(() => multiplyCentavos(100, 1.5)).toThrow(TypeError);
  });

  it('applies basis points with half-up rounding', () => {
    expect(applyBasisPoints(12345, 1000)).toBe(1235); // 1234.5 -> 1235
    expect(applyBasisPoints(12344, 1000)).toBe(1234); // 1234.4 -> 1234
    expect(applyBasisPoints(999, 0)).toBe(0);
    expect(applyBasisPoints(999, 10_000)).toBe(999);
    expect(() => applyBasisPoints(100, 10_001)).toThrow(TypeError);
  });

  it('parses peso strings without floating-point error', () => {
    expect(parsePesos('125.50')).toBe(12550);
    expect(parsePesos('125.5')).toBe(12550);
    expect(parsePesos('1,250')).toBe(125000);
    expect(parsePesos('0.29')).toBe(29); // 0.29 * 100 === 28.999999999999996 in floats
    expect(() => parsePesos('1.234')).toThrow(TypeError);
    expect(() => parsePesos('-5')).toThrow(TypeError);
    expect(() => parsePesos('abc')).toThrow(TypeError);
  });

  it('formats centavos as pesos with separators and two decimals', () => {
    expect(formatPHP(0)).toBe('₱0.00');
    expect(formatPHP(50)).toBe('₱0.50');
    expect(formatPHP(12550)).toBe('₱125.50');
    expect(formatPHP(125050)).toBe('₱1,250.50');
    expect(formatPHP(100000000)).toBe('₱1,000,000.00');
    expect(formatPHP(-12550)).toBe('−₱125.50');
  });

  it('formats invalid amounts as an empty string instead of throwing', () => {
    expect(formatPHP(12.5)).toBe('');
    expect(formatPHP(null)).toBe('');
    expect(formatPHP(undefined)).toBe('');
    expect(formatPHP('12550')).toBe('');
  });
});
