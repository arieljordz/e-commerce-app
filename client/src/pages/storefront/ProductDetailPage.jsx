import { ProductReviews } from '../../features/reviews/ProductReviews.jsx';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useProduct, useStoreInfo } from '../../features/catalog/queries.js';
import {
  defaultSelection,
  findVariant,
  optionValueState,
  selectValue,
} from '../../features/catalog/variantSelection.js';
import { Price } from '../../components/catalog/Price.jsx';
import { AddToCart, WishlistButton } from '../../features/cart/AddToCart.jsx';
import { QueryError } from '../../components/ui/QueryState.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { Stars } from '../../features/reviews/Stars.jsx';
import {
  CashIcon,
  ICON_LG,
  ICON_MD,
  ProductsIcon,
  ShippedIcon,
  WalletIcon,
} from '../../components/ui/icons.js';
import { formatPHP } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';

/**
 * All photos sit in one strip that snaps to a photo at a time, so phones can swipe.
 * The thumbnails move the strip; from lg they are a rail beside it.
 */
function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  const strip = useRef(null);
  if (!images.length) {
    return (
      <div className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-slate-100 text-sm text-slate-600">
        <ProductsIcon size={ICON_LG} />
        No image
      </div>
    );
  }

  function show(i) {
    setIndex(i);
    const list = strip.current;
    if (list) list.scrollLeft = i * list.clientWidth;
  }

  return (
    <div className="flex flex-col gap-3 lg:flex-row-reverse lg:items-start">
      <div className="relative min-w-0 flex-1">
        <ul
          ref={strip}
          onScroll={(event) => {
            const { scrollLeft, clientWidth } = event.currentTarget;
            if (clientWidth) setIndex(Math.round(scrollLeft / clientWidth));
          }}
          className="flex aspect-square snap-x snap-mandatory overflow-x-auto overflow-y-hidden rounded-xl bg-slate-100 [scrollbar-width:none]"
        >
          {images.map((image, i) => (
            <li key={image.id} className="h-full w-full shrink-0 snap-center">
              <img
                src={imageUrl(image.url, { width: 900 })}
                alt={image.alt || name}
                loading={i === 0 ? 'eager' : 'lazy'}
                className="h-full w-full object-cover"
              />
            </li>
          ))}
        </ul>
        {images.length > 1 && (
          <p
            aria-hidden="true"
            className="absolute right-3 bottom-3 rounded-full bg-pine/85 px-2.5 py-1 text-xs font-semibold text-on-dark tabular-nums"
          >
            {index + 1} / {images.length}
          </p>
        )}
      </div>
      {images.length > 1 && (
        <ul
          className="flex shrink-0 gap-2 overflow-x-auto p-0.5 lg:max-h-[calc(100dvh-10rem)] lg:flex-col lg:overflow-x-visible lg:overflow-y-auto"
          aria-label="Product images"
        >
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                onClick={() => show(i)}
                aria-label={`Show image ${i + 1} of ${images.length}`}
                aria-pressed={i === index}
                className={`block h-16 w-16 overflow-hidden rounded-lg border-2 transition-colors ${i === index ? 'border-fern' : 'border-transparent hover:border-slate-300'}`}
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

/** Shipping and payment facts from Store settings, where people decide to buy. */
function DeliveryNote() {
  const store = useStoreInfo().data;
  if (!store) return null;
  const free = store.freeShippingThresholdCentavos;
  return (
    <ul className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-700">
      <li className="flex gap-3">
        <ShippedIcon size={ICON_MD} className="shrink-0 text-fern" />
        <span>
          {formatPHP(store.shippingFeeCentavos)} nationwide shipping
          {free != null && `, free on orders of ${formatPHP(free)} or more`}
        </span>
      </li>
      {store.codEnabled && (
        <li className="flex gap-3">
          <CashIcon size={ICON_MD} className="shrink-0 text-fern" />
          <span>Cash on delivery for orders up to {formatPHP(store.codMaxOrderTotalCentavos)}</span>
        </li>
      )}
      {store.onlinePaymentEnabled && (
        <li className="flex gap-3">
          <WalletIcon size={ICON_MD} className="shrink-0 text-fern" />
          <span>Pay online with GCash or Maya</span>
        </li>
      )}
    </ul>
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
              className={`min-h-11 min-w-11 rounded-lg border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                selected
                  ? 'border-pine bg-pine text-volt'
                  : 'border-field enabled-hover:border-fern enabled-hover:bg-mint'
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

  const price = variant
    ? { minCentavos: variant.priceCentavos, compareAtCentavos: variant.compareAtPriceCentavos }
    : { minCentavos: product.priceMinCentavos, maxCentavos: product.priceMaxCentavos };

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
      {/* From tablet width up the photo stays in view (below the sticky header) while the
          details, description and reviews scroll beside it, so the column next to a tall
          photo is never left empty. On phones everything stacks in reading order. */}
      <div className="grid gap-6 md:grid-cols-2 md:gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <div className="min-w-0 md:sticky md:top-24 md:self-start">
          <Gallery images={product.images} name={product.name} />
        </div>
        <div className="min-w-0 space-y-6">
          <div className="space-y-2">
            {product.brand && <p className="text-sm text-slate-500">{product.brand}</p>}
            <h1 className="text-2xl font-bold tracking-tight text-balance break-words sm:text-3xl">
              {product.name}
            </h1>
            {product.ratingCount > 0 && (
              <a
                href="#reviews-heading"
                className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-600 hover:text-forest hover:underline sm:min-h-0"
              >
                <Stars rating={product.ratingAverage} />
                {product.ratingCount} {product.ratingCount === 1 ? 'review' : 'reviews'}
              </a>
            )}
            <Price size="lg" {...price} />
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
            <AddToCart key={variant?.id ?? 'none'} variant={variant} price={<Price {...price} />} />
            <WishlistButton productId={product.id} />
          </div>

          <DeliveryNote />

          {product.description && (
            <section aria-labelledby="description-heading" className="space-y-2">
              <h2 id="description-heading" className="text-sm font-semibold">
                Description
              </h2>
              {/* Plain text: line breaks are kept, nothing is rendered as HTML. */}
              <p className="text-sm whitespace-pre-line text-slate-700">{product.description}</p>
            </section>
          )}

          <ProductReviews
            slug={product.slug}
            ratingAverage={product.ratingAverage ?? 0}
            ratingCount={product.ratingCount ?? 0}
          />
        </div>
      </div>
    </div>
  );
}

/** Grey blocks in the page's shape while the product loads, so nothing jumps. */
function ProductSkeleton() {
  const block = 'animate-pulse rounded-lg bg-slate-100';
  return (
    <div role="status">
      <span className="sr-only">Loading product…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className={`h-5 w-40 ${block}`} />
        <div className="grid gap-6 md:grid-cols-2 md:gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
          <div className={`aspect-square ${block}`} />
          <div className="space-y-6">
            <div className="space-y-3">
              <div className={`h-8 w-3/4 ${block}`} />
              <div className={`h-8 w-1/3 ${block}`} />
            </div>
            <div className={`h-11 w-full ${block}`} />
            <div className={`h-12 w-full ${block}`} />
            <div className={`h-32 w-full ${block}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProductDetailPage() {
  const { slug } = useParams();
  const product = useProduct(slug);

  if (product.isPending) return <ProductSkeleton />;
  if (product.isError && !product.data) {
    if (product.error.status === 404 || product.error.status === 400) return <NotFoundPage />;
    return <QueryError query={product} />;
  }
  // key: reset the selection when navigating between products.
  return <ProductView key={product.data.id} product={product.data} />;
}
