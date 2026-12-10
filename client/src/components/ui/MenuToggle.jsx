import { CloseIcon, ICON_LG, MenuIcon } from './icons.js';

/** Hamburger / close button. `badge` shows a small dot (e.g. unread notifications). */
export function MenuToggle({
  open,
  onClick,
  controls,
  label = 'Menu',
  badge = false,
  className = '',
}) {
  return (
    <button
      type="button"
      data-menu-toggle
      aria-expanded={open}
      aria-controls={controls}
      onClick={onClick}
      className={`relative inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-700 hover:bg-mint hover:text-forest ${className}`}
    >
      <span className="sr-only">{label}</span>
      {open ? <CloseIcon size={ICON_LG} /> : <MenuIcon size={ICON_LG} />}
      {badge && !open && (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white"
        />
      )}
    </button>
  );
}
