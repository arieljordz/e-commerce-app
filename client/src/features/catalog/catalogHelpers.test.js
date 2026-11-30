import { describe, expect, it } from 'vitest';
import {
  centavosToPesosInput,
  formatPHP,
  formatPriceRange,
  pesosToCentavos,
} from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';
import {
  defaultSelection,
  findVariant,
  optionValueState,
  selectValue,
} from './variantSelection.js';
import {
  combinations,
  missingCombinations,
  optionKeyOf,
  suggestSku,
} from '../admin-catalog/variantMatrix.js';
import { variantChanges } from '../admin-catalog/variantForm.js';

describe('money', () => {
  it('formats centavos as pesos', () => {
    expect(formatPHP(12550)).toBe('₱125.50');
    expect(formatPHP(100000000)).toBe('₱1,000,000.00');
    expect(formatPHP(null)).toBe('');
    expect(formatPriceRange(49900, 49900)).toBe('₱499.00');
    expect(formatPriceRange(49900, 99900)).toBe('₱499.00 – ₱999.00');
  });

  it('parses admin input into centavos without floating point', () => {
    expect(pesosToCentavos('1,250.5')).toBe(125050);
    expect(pesosToCentavos('₱ 0.10')).toBe(10);
    // 0.1 + 0.2 style errors are impossible: 19.99 is exactly 1999.
    expect(pesosToCentavos('19.99')).toBe(1999);
    expect(pesosToCentavos('')).toBeNull();
    expect(pesosToCentavos('1.999')).toBeNaN();
    expect(pesosToCentavos('-5')).toBeNaN();
    expect(centavosToPesosInput(125005)).toBe('1250.05');
    expect(centavosToPesosInput(null)).toBe('');
  });
});

describe('imageUrl', () => {
  it('adds Cloudinary transformations and leaves other URLs alone', () => {
    expect(
      imageUrl('https://res.cloudinary.com/demo/image/upload/v1/store/a.jpg', { width: 400 }),
    ).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_400/v1/store/a.jpg',
    );
    expect(imageUrl('/uploads/a.png', { width: 400 })).toBe('/uploads/a.png');
    expect(imageUrl(undefined)).toBe('');
  });
});

const v = (sku, color, size, available = true) => ({
  id: sku,
  sku,
  available,
  optionValues: [
    { name: 'Color', value: color },
    { name: 'Size', value: size },
  ],
});
const shirt = {
  options: [
    { name: 'Color', values: ['Red', 'Blue'] },
    { name: 'Size', values: ['S', 'M'] },
  ],
  // Blue/M does not exist; Red/S is sold out.
  variants: [v('RS', 'Red', 'S', false), v('RM', 'Red', 'M'), v('BS', 'Blue', 'S')],
};

describe('variant selection', () => {
  it('starts on the first available variant', () => {
    expect(defaultSelection(shirt)).toEqual({ Color: 'Red', Size: 'M' });
    expect(defaultSelection({ options: [], variants: [{ optionValues: [] }] })).toEqual({});
  });

  it('finds the variant for a complete selection only', () => {
    expect(findVariant(shirt, { Color: 'Blue', Size: 'S' }).sku).toBe('BS');
    expect(findVariant(shirt, { Color: 'Blue' })).toBeNull();
    expect(findVariant(shirt, { Color: 'Blue', Size: 'M' })).toBeNull();
    expect(findVariant({ options: [], variants: [{ sku: 'ONE' }] }, {}).sku).toBe('ONE');
  });

  it('marks values unavailable or sold out given the other choices', () => {
    expect(optionValueState(shirt, { Color: 'Blue', Size: 'S' }, 'Size', 'M')).toBe('unavailable');
    expect(optionValueState(shirt, { Color: 'Red', Size: 'M' }, 'Size', 'S')).toBe('sold_out');
    expect(optionValueState(shirt, { Color: 'Red', Size: 'M' }, 'Color', 'Blue')).toBe(
      'unavailable',
    );
    expect(optionValueState(shirt, { Color: 'Red', Size: 'S' }, 'Color', 'Blue')).toBe('available');
  });

  it('switches to a valid combination when a choice would not exist', () => {
    expect(selectValue(shirt, { Color: 'Red', Size: 'M' }, 'Color', 'Blue')).toEqual({
      Color: 'Blue',
      Size: 'S',
    });
    expect(selectValue(shirt, { Color: 'Red', Size: 'M' }, 'Size', 'S')).toEqual({
      Color: 'Red',
      Size: 'S',
    });
  });
});

describe('variant matrix (admin)', () => {
  it('builds combinations and finds the missing ones', () => {
    expect(combinations([])).toEqual([[]]);
    expect(combinations(shirt.options)).toHaveLength(4);
    const product = {
      options: shirt.options,
      variants: shirt.variants.map((variant) => ({
        ...variant,
        optionKey: optionKeyOf(variant.optionValues),
      })),
    };
    expect(missingCombinations(product)).toEqual([
      [
        { name: 'Color', value: 'Blue' },
        { name: 'Size', value: 'M' },
      ],
    ]);
  });

  it('suggests valid SKUs', () => {
    expect(suggestSku('linen-shirt', [{ name: 'Color', value: 'Café Red' }])).toBe(
      'LINEN-SHIRT-CAFE-RED',
    );
    expect(suggestSku('mug', [])).toBe('MUG');
    expect(suggestSku('a', [])).toBe('A00');
    expect(suggestSku('x'.repeat(50), [{ name: 'Size', value: 'y'.repeat(50) }])).toMatch(
      /^[A-Z0-9-]{3,40}$/,
    );
  });

  it('sends only changed variant fields and validates prices', () => {
    const variant = {
      sku: 'MUG-1',
      priceCentavos: 25000,
      compareAtPriceCentavos: null,
      lowStockThreshold: 5,
      isActive: true,
    };
    const form = {
      sku: 'mug-1',
      price: '250.00',
      compareAt: '',
      lowStockThreshold: '5',
      isActive: true,
    };
    expect(variantChanges(variant, form)).toEqual({ body: {} });
    expect(variantChanges(variant, { ...form, price: '199.5', compareAt: '250' })).toEqual({
      body: { priceCentavos: 19950, compareAtPriceCentavos: 25000 },
    });
    expect(variantChanges(variant, { ...form, compareAt: '100' }).error).toMatch(/higher/);
    expect(variantChanges(variant, { ...form, price: '0' }).error).toMatch(/greater than zero/);
    expect(variantChanges(variant, { ...form, lowStockThreshold: '1.5' }).error).toMatch(/whole/);
  });
});
