/**
 * The one loading ring. Hidden from screen readers: the text beside it says what is
 * happening. It takes the text colour unless `className` sets other border colours, and
 * stands still for people who ask for reduced motion (index.css).
 */
export function Spinner({ className = 'border-current border-t-transparent' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 ${className}`}
    />
  );
}
