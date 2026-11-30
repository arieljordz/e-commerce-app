import { Link } from 'react-router';
import { Price } from './Price.jsx';
import { imageUrl } from '../../utils/imageUrl.js';

export function ProductCard({ product }) {
  return (
    <article className="group relative flex flex-col">
      <div className="aspect-square overflow-hidden rounded-lg bg-slate-100">
        {product.image ? (
          <img
            src={imageUrl(product.image.url, { width: 480 })}
            alt={product.image.alt || product.name}
            loading="lazy"
            className="h-full w-full object-cover transition group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            No image
          </div>
        )}
      </div>
      <div className="mt-3 space-y-1">
        {product.brand && <p className="text-xs text-slate-500">{product.brand}</p>}
        <h3 className="text-sm font-medium text-slate-900">
          {/* The link covers the whole card; the title is its accessible name. */}
          <Link to={`/products/${product.slug}`} className="after:absolute after:inset-0">
            {product.name}
          </Link>
        </h3>
        <Price
          minCentavos={product.priceMinCentavos}
          maxCentavos={product.priceMaxCentavos}
          compareAtCentavos={product.compareAtPriceCentavos}
        />
        {!product.available && <p className="text-xs font-medium text-slate-500">Sold out</p>}
      </div>
    </article>
  );
}

export function ProductGrid({ products }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}
