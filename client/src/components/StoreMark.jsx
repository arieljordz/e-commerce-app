/**
 * The store's logo mark: a Volt shopping bag on a Pine tile with the brand diamond cut out,
 * the same drawing as the app icon (client/scripts/generate-icons.js; keep them in step).
 * Drawn here rather than loaded from /favicon.svg so it follows the theme colours.
 * Decorative: the store name next to it is the link's text.
 */
export function StoreMark({ size = 28, className = '' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
    >
      <rect width="100" height="100" rx="22" className="fill-pine" />
      <path
        d="M39 40V36A11 11 0 0 1 61 36V40"
        fill="none"
        strokeWidth="4.8"
        className="stroke-volt"
      />
      <path
        d="M34.5 40.5H65.5L72.5 75.5H27.5Z"
        strokeWidth="9"
        strokeLinejoin="round"
        className="fill-volt stroke-volt"
      />
      <rect
        x="43.28"
        y="53.28"
        width="13.44"
        height="13.44"
        rx="1.5"
        transform="rotate(45 50 60)"
        className="fill-pine"
      />
    </svg>
  );
}
