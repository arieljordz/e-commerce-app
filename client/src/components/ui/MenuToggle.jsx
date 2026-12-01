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
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
      </svg>
      {badge && !open && (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white"
        />
      )}
    </button>
  );
}
