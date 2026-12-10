import { ICON_SM } from './icons.js';

const VARIANTS = {
  primary: 'bg-volt font-semibold text-pine hover:bg-volt-strong active:bg-volt-strong',
  secondary: 'border border-slate-300 bg-white text-slate-900 hover:border-fern hover:bg-mint',
  // Solid red-600 is not remapped by the dark theme, so white text stays ~4.8:1 in both.
  danger: 'bg-red-600 font-semibold text-on-dark hover:bg-red-600/90 active:bg-red-600/80',
  link: 'px-0 py-0 text-fern underline decoration-volt decoration-2 underline-offset-4 hover:text-forest',
};

export function Button({
  loading = false,
  loadingText,
  variant = 'primary',
  icon: Icon,
  className = '',
  disabled,
  children,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {/* `icon` sits before the text; it is decorative, the text is the button's name. */}
      {Icon && <Icon size={ICON_SM} className="shrink-0" />}
      {loading ? (loadingText ?? children) : children}
    </button>
  );
}
