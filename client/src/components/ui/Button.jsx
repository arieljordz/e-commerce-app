import { ICON_SM } from './icons.js';
import { buttonClass } from './buttonClass.js';

export function Button({
  loading = false,
  loadingText,
  variant = 'primary',
  size = 'md',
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
      className={buttonClass({ variant, size, className })}
      {...props}
    >
      {/* `icon` sits before the text; it is decorative, the text is the button's name. */}
      {Icon && <Icon size={ICON_SM} className="shrink-0" />}
      {loading ? (loadingText ?? children) : children}
    </button>
  );
}
