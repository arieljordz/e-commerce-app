const VARIANTS = {
  primary: 'bg-volt font-semibold text-pine hover:bg-volt-strong active:bg-volt-strong',
  secondary: 'border border-slate-300 bg-white text-slate-900 hover:border-fern hover:bg-mint',
  link: 'px-0 py-0 text-fern underline decoration-volt decoration-2 underline-offset-4 hover:text-forest',
};

export function Button({
  loading = false,
  loadingText,
  variant = 'primary',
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
      className={`inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {loading ? (loadingText ?? children) : children}
    </button>
  );
}
