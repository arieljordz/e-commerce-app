import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, 'index.css'), 'utf8');
const darkStart = css.indexOf(":root[data-theme='dark'] {");
const darkBlock = css.slice(darkStart, css.indexOf('\n}', darkStart));
const lightBlock = css.slice(css.indexOf('@theme {'), darkStart);

const token = (block, name) =>
  new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(block)?.[1];

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

describe('theme contrast (WCAG 2.2 AA)', () => {
  // Tailwind's own white and slate-50; the light theme does not redefine them.
  const light = { white: '#ffffff', 'slate-50': '#f8fafc', mint: token(lightBlock, 'mint') };
  const dark = {
    white: token(darkBlock, 'white'),
    'slate-50': token(darkBlock, 'slate-50'),
    mint: token(darkBlock, 'mint'),
  };

  it.each([
    ['light', lightBlock, light],
    ['dark', darkBlock, dark],
  ])('field borders stand out from every %s surface', (_theme, block, surfaces) => {
    for (const surface of Object.values(surfaces)) {
      expect(contrast(token(block, 'field'), surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it('placeholders are readable in the dark theme', () => {
    expect(contrast(token(darkBlock, 'slate-500'), dark.white)).toBeGreaterThanOrEqual(4.5);
  });

  it('the focus ring used on pine panels is visible', () => {
    expect(contrast(token(lightBlock, 'volt'), token(lightBlock, 'pine'))).toBeGreaterThan(3);
    expect(contrast(token(lightBlock, 'volt'), token(darkBlock, 'pine'))).toBeGreaterThan(3);
  });
});
