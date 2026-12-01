import { ProductReviews } from '../../features/reviews/ProductReviews.jsx';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useProduct } from '../../features/catalog/queries.js';
import {
  defaultSelection,
  findVariant,
  optionValueState,
  selectValue,
} from '../../features/catalog/variantSelection.js';
import { Price } from '../../components/catalog/Price.jsx';
import { AddToCart, WishlistButton } from '../../features/cart/AddToCart.jsx';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { imageUrl } from '../../utils/imageUrl.js';

function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  if (!images.length) {
    return <div className="aspect-square rounded-lg bg-slate-100" aria-hidden="true" />;
  }
  const current = images[Math.min(index, images.length - 1)];
  return (
    <div className="space-y-3">
      <div className="aspect-square overflow-hidden rounded-lg bg-slate-100">
        <img
          src={imageUrl(current.url, { width: 900 })}
          alt={current.alt || name}
          className="h-full w-full object-cover"
        />
      </div>
      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto" aria-label="Product images">
          {images.map((image, i) => (
            <li key={image.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show image ${i + 1} of ${images.length}`}
                aria-pressed={i === index}
                className={`block h-16 w-16 overflow-hidden rounded-md border-2 ${i === index ? 'border-slate-900' : 'border-transparent'}`}
              >
                <img
                  src={imageUrl(image.url, { width: 128 })}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OptionPicker({ product, option, selection, onSelect }) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">
        {option.name}
        {selection[option.name] && (
          <span className="font-normal text-slate-600">: {selection[option.name]}</span>
        )}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {option.values.map((value) => {
          const state = optionValueState(product, selection, option.name, value);
          const selected = selection[option.name] === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              disabled={state === 'unavailable'}
              onClick={() => onSelect(option.name, value)}
              className={`rounded-md border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                selected
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 hover:border-slate-900'
              } ${state === 'sold_out' ? 'line-through' : ''}`}
            >
              {value}
              {state === 'sold_out' && <span className="sr-only"> (sold out)</span>}
              {state === 'unavailable' && <span className="sr-only"> (not available)</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function ProductView({ product }) {
  const [selection, setSelection] = useState(() => defaultSelection(product));
  const variant = findVariant(product, selection);

  let stockMessage = 'Choose options to see availability.';
  if (variant) {
    if (!variant.available) stockMessage = 'Sold out';
    else if (variant.lowStock) stockMessage = 'Only a few left';
    else stockMessage = 'In stock';
  }

  return (
    <div className="space-y-6">
      {product.categories[0] && (
        <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
          <ol className="flex flex-wrap gap-1">
            <li>
              <Link to="/products" className="hover:text-slate-900">
                Products
              </Link>
              <span aria-hidden="true"> /</span>
            </li>
            <li>
              <Link
                to={`/products?category=${product.categories[0].slug}`}
                className="hover:text-slate-900"
              >
                {product.categories[0].name}
              </Link>
            </li>
          </ol>
        </nav>
      )}
      <div className="grid gap-8 md:grid-cols-2">
        <Gallery images={product.images} name={product.name} />
        <div className="space-y-6">
          <div className="space-y-2">
            {product.brand && <p className="text-sm text-slate-500">{product.brand}</p>}
            <h1 className="text-2xl font-bold tracking-tight">{product.name}</h1>
            {variant ? (
              <Price
                size="lg"
                minCentavos={variant.priceCentavos}
                compareAtCentavos={variant.compareAtPriceCentavos}
              />
            ) : (
              <Price
                size="lg"
                minCentavos={product.priceMinCentavos}
                maxCentavos={product.priceMaxCentavos}
              />
            )}
          </div>

          {product.options.map((option) => (
            <OptionPicker
              key={option.name}
              product={product}
              option={option}
              selection={selection}
              onSelect={(name, value) => setSelection((s) => selectValue(product, s, name, value))}
            />
          ))}

          <p
            aria-live="polite"
            className={`text-sm font-medium ${variant && !variant.available ? 'text-red-700' : 'text-slate-700'}`}
          >
            {stockMessage}
          </p>

          <div className="space-y-3">
            {/* Keyed by variant so the quantity and messages reset on a new choice. */}
            <AddToCart key={variant?.id ?? 'none'} variant={variant} />
            <WishlistButton productId={product.id} />
          </div>

          {product.description && (
            <section aria-labelledby="description-heading" className="space-y-2">
              <h2 id="description-heading" className="text-sm font-semibold">
                Description
              </h2>
              {/* Plain text: line breaks are kept, nothing is rendered as HTML. */}
              <p className="text-sm whitespace-pre-line text-slate-700">{product.description}</p>
            </section>
          )}
        </div>
      </div>
      <ProductReviews
        slug={product.slug}
        ratingAverage={product.ratingAverage ?? 0}
        ratingCount={product.ratingCount ?? 0}
      />
    </div>
  );
}

export function ProductDetailPage() {
  const { slug } = useParams();
  const product = useProduct(slug);

  if (product.isPending) return <PageLoading label="Loading product…" />;
  if (product.isError) {
    if (product.error.status === 404 || product.error.status === 400) return <NotFoundPage />;
    return <FormAlert>{product.error.message}</FormAlert>;
  }
  // key: reset the selection when navigating between products.
  return <ProductView key={product.data.id} product={product.data} />;
}
