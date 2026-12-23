import { Link } from 'react-router';
import { useCategories, useProducts, useStoreInfo } from '../../features/catalog/queries.js';
import { categoryIcon } from '../../features/catalog/categoryIcon.js';
import {
  ProductGrid,
  ProductGridSkeleton,
  ProductShelf,
} from '../../components/catalog/ProductCard.jsx';
import { StoreMark } from '../../components/StoreMark.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { buttonClass } from '../../components/ui/buttonClass.js';
import {
  CashIcon,
  ICON_LG,
  ICON_SM,
  NextStepIcon,
  ProductsIcon,
  ReviewsIcon,
  ShippedIcon,
  WalletIcon,
} from '../../components/ui/icons.js';
import { formatPHP } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';

const NEWEST = { sort: 'newest', limit: 10 };
const SHELVES = 3;

function Hero({ products, store }) {
  const photos = products.filter((p) => p.image).slice(0, 3);
  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-pine text-on-dark">
      {/* Soft neon light behind the photos; decorative only. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 -z-10 h-56 w-56 rounded-full bg-volt/25 blur-3xl md:-top-32 md:h-[28rem] md:w-[28rem]"
      />
      <div className="grid items-center gap-8 px-6 py-10 sm:px-10 sm:py-14 md:grid-cols-[1.1fr_1fr] lg:px-14 lg:py-16">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl lg:text-5xl lg:leading-tight">
            Everyday finds, delivered nationwide.
          </h1>
          <p className="mt-4 max-w-md text-emerald-100 sm:text-lg">
            Browse what’s new and order in a few taps.
            {store?.codEnabled && ' Pay in cash when it arrives.'}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to="/products"
              className={buttonClass({ size: 'lg', className: 'shadow-glow sm:text-base' })}
            >
              Shop all products
              <NextStepIcon size={ICON_SM} />
            </Link>
            <a
              href="#categories-heading"
              className="inline-flex min-h-11 items-center rounded-lg border border-emerald-600 px-5 text-sm font-semibold transition-colors hover:border-volt hover:text-volt sm:text-base"
            >
              Browse categories
            </a>
          </div>
        </div>

        {photos.length === 3 ? (
          <div aria-hidden="true" className="hidden grid-cols-5 grid-rows-2 gap-3 md:grid">
            {photos.map((product, i) => (
              <img
                key={product.id}
                src={imageUrl(product.image.url, { width: i === 0 ? 640 : 360 })}
                alt=""
                className={`h-full w-full rounded-xl object-cover ${
                  i === 0 ? 'col-span-3 row-span-2 aspect-[3/4]' : 'col-span-2 min-h-0'
                }`}
              />
            ))}
          </div>
        ) : (
          <div aria-hidden="true" className="hidden justify-center md:flex">
            <StoreMark size={220} className="-rotate-6" />
          </div>
        )}
      </div>
    </section>
  );
}

/** Only facts from Store settings and how the store works; nothing is shown that isn't true. */
function StorePromises({ store }) {
  if (!store) return null;
  const free = store.freeShippingThresholdCentavos;
  const items = [
    {
      icon: ShippedIcon,
      title: 'Nationwide shipping',
      text:
        free != null
          ? `Free on orders of ${formatPHP(free)} or more`
          : `${formatPHP(store.shippingFeeCentavos)} flat fee per order`,
    },
    store.codEnabled && {
      icon: CashIcon,
      title: 'Cash on delivery',
      text: `For orders up to ${formatPHP(store.codMaxOrderTotalCentavos)}`,
    },
    store.onlinePaymentEnabled && {
      icon: WalletIcon,
      title: 'GCash and Maya',
      text: 'Pay online at checkout',
    },
    {
      icon: ReviewsIcon,
      title: 'Reviews from buyers',
      text: 'Written after their order was delivered',
    },
  ].filter(Boolean);

  return (
    <ul
      aria-label="Why shop here"
      className="grid gap-x-6 gap-y-4 rounded-2xl border border-slate-200 p-5 sm:grid-cols-2 lg:flex lg:justify-between lg:px-8"
    >
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title} className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mint text-fern">
            <Icon size={ICON_LG} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block text-sm text-slate-600">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function SectionHeading({ id, title, to, linkLabel }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 id={id} className="text-xl font-bold tracking-tight sm:text-2xl">
        {title}
      </h2>
      {to && (
        <Link
          to={to}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-fern hover:text-forest hover:underline"
        >
          View all
          <span className="sr-only"> {linkLabel}</span>
          <NextStepIcon size={ICON_SM} />
        </Link>
      )}
    </div>
  );
}

function CategoryTiles({ tree }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
      {tree.map((category) => {
        const Icon = categoryIcon(category.name);
        return (
          <li key={category.id} className="min-w-0">
            <Link
              to={`/products?category=${category.slug}`}
              className="group flex h-full flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-5 text-center text-sm font-semibold transition hover:border-fern hover:bg-mint hover:text-forest"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-pine text-volt transition group-hover:shadow-glow">
                <Icon size={ICON_LG} />
              </span>
              <span className="max-w-full break-words">{category.name}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A row for one category. An extra, so it stays out of the way when empty or unavailable. */
function CategoryShelf({ category }) {
  const products = useProducts({ category: category.slug, sort: 'newest', limit: 5 });
  if (!products.data?.data.length) return null;
  const id = `shelf-${category.slug}`;
  return (
    <section aria-labelledby={id} className="space-y-4">
      <SectionHeading
        id={id}
        title={category.name}
        to={`/products?category=${category.slug}`}
        linkLabel={`in ${category.name}`}
      />
      <ProductShelf products={products.data.data} />
    </section>
  );
}

export function HomePage() {
  const categories = useCategories();
  const newest = useProducts(NEWEST);
  const store = useStoreInfo().data;

  return (
    <div className="space-y-12 sm:space-y-16">
      <div className="space-y-5">
        <Hero products={newest.data?.data ?? []} store={store} />
        <StorePromises store={store} />
      </div>

      <section aria-labelledby="categories-heading" className="space-y-4">
        <SectionHeading id="categories-heading" title="Shop by category" />
        <QueryState query={categories} loadingLabel="Loading categories…">
          {(tree) =>
            tree.length ? (
              <CategoryTiles tree={tree} />
            ) : (
              <p className="text-sm text-slate-600">No categories yet.</p>
            )
          }
        </QueryState>
      </section>

      <section aria-labelledby="newest-heading" className="space-y-4">
        <SectionHeading
          id="newest-heading"
          title="New arrivals"
          to="/products?sort=newest"
          linkLabel="new arrivals"
        />
        <QueryState
          query={newest}
          loadingLabel="Loading products…"
          skeleton={<ProductGridSkeleton />}
        >
          {({ data }) =>
            data.length ? (
              <ProductGrid products={data} />
            ) : (
              <EmptyState icon={ProductsIcon} title="No products yet">
                Check back soon.
              </EmptyState>
            )
          }
        </QueryState>
      </section>

      {(categories.data ?? []).slice(0, SHELVES).map((category) => (
        <CategoryShelf key={category.id} category={category} />
      ))}
    </div>
  );
}
