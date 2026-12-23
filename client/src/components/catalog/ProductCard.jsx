import { Link } from 'react-router';
import { Price } from './Price.jsx';
import { WishlistHeart } from '../../features/cart/WishlistHeart.jsx';
import { imageUrl } from '../../utils/imageUrl.js';
import { percentOff } from '../../utils/money.js';
import { ICON_LG, ProductsIcon, StarIcon } from '../ui/icons.js';

export function ProductCard({ product, wishlist = true }) {
  const off = percentOff(product.priceMinCentavos, product.compareAtPriceCentavos);
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition duration-200 hover:border-fern hover:shadow-lift">
      <div className="relative aspect-square overflow-hidden bg-slate-100">
        {product.image ? (
          <img
            src={imageUrl(product.image.url, { width: 480 })}
            alt={product.image.alt || product.name}
            loading="lazy"
            className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${product.available ? '' : 'opacity-50 grayscale'}`}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-slate-500">
            <ProductsIcon size={ICON_LG} />
            No image
          </div>
        )}
        {product.available ? (
          off > 0 && (
            <p className="absolute top-2 left-2 rounded-full bg-volt px-2 py-0.5 text-xs font-bold text-pine">
              {off}% off
            </p>
          )
        ) : (
          <p className="absolute inset-x-0 bottom-0 bg-pine/90 py-1.5 text-center text-xs font-semibold text-on-dark">
            Sold out
          </p>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        {product.brand && <p className="truncate text-xs text-slate-500">{product.brand}</p>}
        <h3 className="line-clamp-2 text-sm font-medium break-words text-slate-900">
          {/* The link covers the whole card; the title is its accessible name. */}
          <Link to={`/products/${product.slug}`} className="after:absolute after:inset-0">
            {product.name}
          </Link>
        </h3>
        {product.ratingCount > 0 && (
          <p className="flex items-center gap-1 text-xs text-slate-600">
            <StarIcon size={14} className="fill-current text-amber-500" />
            <span className="sr-only">Rated </span>
            {product.ratingAverage.toFixed(1)}
            <span className="sr-only"> out of 5 from</span> ({product.ratingCount})
            <span className="sr-only"> {product.ratingCount === 1 ? 'review' : 'reviews'}</span>
          </p>
        )}
        <div className="mt-auto pt-1">
          <Price
            minCentavos={product.priceMinCentavos}
            maxCentavos={product.priceMaxCentavos}
            compareAtCentavos={product.compareAtPriceCentavos}
          />
        </div>
      </div>
      {wishlist && <WishlistHeart product={product} />}
    </article>
  );
}

// `full`: the whole page width. `beside`: next to the filters on the product list.
const COLUMNS = {
  full: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
  beside: 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
};

export function ProductGrid({ products, columns = 'full' }) {
  return (
    <ul className={`grid gap-3 sm:gap-5 ${COLUMNS[columns]}`}>
      {products.map((product) => (
        <li key={product.id} className="min-w-0">
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}

const SHELF =
  '-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:gap-5 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0 lg:pb-0';
const SHELF_ITEM = 'w-44 shrink-0 snap-start sm:w-52 lg:w-auto lg:min-w-0';

/** One row of up to five products: swipes sideways below lg, a plain row from lg. */
export function ProductShelf({ products }) {
  return (
    <ul className={SHELF}>
      {products.map((product) => (
        <li key={product.id} className={SHELF_ITEM}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}

function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="aspect-square animate-pulse bg-slate-100" />
      <div className="space-y-2 p-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
      </div>
    </div>
  );
}

/** Grey cards in the grid's shape while products load, so the page doesn't jump. */
export function ProductGridSkeleton({ count = 10, columns = 'full' }) {
  return (
    <div aria-hidden="true" className={`grid gap-3 sm:gap-5 ${COLUMNS[columns]}`}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}
