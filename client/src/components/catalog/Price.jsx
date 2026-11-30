import { formatPHP, formatPriceRange } from '../../utils/money.js';

/**
 * Shows a price or price range, with the compare-at price struck through
 * when it is higher (a sale).
 */
export function Price({ minCentavos, maxCentavos, compareAtCentavos, size = 'base' }) {
  const onSale = compareAtCentavos != null && compareAtCentavos > minCentavos;
  const sizes = { base: 'text-sm', lg: 'text-2xl' };
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${sizes[size]}`}>
      <span className={`font-semibold ${onSale ? 'text-red-700' : 'text-slate-900'}`}>
        {onSale && <span className="sr-only">Sale price </span>}
        {formatPriceRange(minCentavos, maxCentavos)}
      </span>
      {onSale && (
        <s className="text-slate-500">
          <span className="sr-only">Original price </span>
          {formatPHP(compareAtCentavos)}
        </s>
      )}
    </p>
  );
}
