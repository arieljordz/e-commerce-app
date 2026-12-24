// One look for every button, whether it is a <button> or a link that acts like one.
const BASE =
  'inline-flex items-center justify-center gap-2 text-sm transition duration-150 disabled:cursor-not-allowed disabled:opacity-60';

// 44px tall on phones (touch), natural height from `sm`.
const SOLID = 'min-h-11 rounded-lg px-4 py-2 sm:min-h-0';

const VARIANTS = {
  // Neon fill, always with Pine text. It glows on hover only.
  primary: `${SOLID} bg-volt font-semibold text-pine enabled-hover:bg-volt-strong enabled-hover:shadow-glow`,
  secondary: `${SOLID} border border-slate-300 bg-white font-medium text-slate-900 enabled-hover:border-fern enabled-hover:bg-mint`,
  // Solid red-600 is not remapped by the dark theme, so white text stays ~4.8:1 in both.
  danger: `${SOLID} bg-red-600 font-semibold text-on-dark enabled-hover:bg-red-600/90`,
  link: 'min-h-11 sm:min-h-0 px-0 py-0 font-medium text-fern underline decoration-volt decoration-2 underline-offset-4 hover:text-forest',
};

const SIZES = { md: '', lg: 'sm:min-h-12 sm:px-6' };

export function buttonClass({ variant = 'primary', size = 'md', className = '' } = {}) {
  return [BASE, VARIANTS[variant], SIZES[size], className].filter(Boolean).join(' ');
}
