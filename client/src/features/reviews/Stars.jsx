/** Read-only star rating with an accessible label ("4 out of 5 stars"). */
export function Stars({ rating, className = '' }) {
  const rounded = Math.round(rating);
  return (
    <span
      className={`inline-flex text-amber-500 ${className}`}
      role="img"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} aria-hidden="true">
          {n <= rounded ? '★' : '☆'}
        </span>
      ))}
    </span>
  );
}
