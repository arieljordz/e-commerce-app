import { Link } from 'react-router';
import { useCategories, useProducts } from '../../features/catalog/queries.js';
import { ProductGrid } from '../../components/catalog/ProductCard.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { ProductsIcon } from '../../components/ui/icons.js';

const NEWEST = { sort: 'newest', limit: 8 };

export function HomePage() {
  const categories = useCategories();
  const newest = useProducts(NEWEST);

  return (
    <div className="space-y-12">
      <section className="relative overflow-hidden rounded-2xl bg-pine px-6 py-12 text-on-dark sm:px-10 sm:py-16">
        {/* A single neon arc in the corner; decorative only. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-28 h-48 w-48 rounded-full border-[14px] border-volt opacity-90 sm:-top-24 sm:-right-24 sm:h-72 sm:w-72 sm:border-[18px]"
        />
        <h1 className="relative text-3xl font-bold tracking-tight sm:text-4xl">Welcome</h1>
        <p className="relative mt-2 max-w-xl text-emerald-100">
          Everyday essentials, delivered nationwide. Pay online or cash on delivery.
        </p>
        <Link
          to="/products"
          className="relative mt-6 inline-block rounded-md bg-volt px-5 py-2.5 text-sm font-semibold text-pine hover:bg-volt-strong"
        >
          Shop all products
        </Link>
      </section>

      <section aria-labelledby="categories-heading" className="space-y-4">
        <h2 id="categories-heading" className="text-xl font-semibold">
          Shop by category
        </h2>
        <QueryState query={categories} loadingLabel="Loading categories…">
          {(tree) =>
            tree.length ? (
              <ul className="flex flex-wrap gap-2">
                {tree.map((category) => (
                  <li key={category.id}>
                    <Link
                      to={`/products?category=${category.slug}`}
                      className="inline-block rounded-full border border-slate-300 px-4 py-1.5 text-sm hover:border-fern hover:bg-mint hover:text-forest"
                    >
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-600">No categories yet.</p>
            )
          }
        </QueryState>
      </section>

      <section aria-labelledby="newest-heading" className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 id="newest-heading" className="text-xl font-semibold">
            New arrivals
          </h2>
          <Link
            to="/products"
            className="text-sm text-fern underline decoration-volt decoration-2 underline-offset-4 hover:text-forest"
          >
            View all
          </Link>
        </div>
        <QueryState query={newest} loadingLabel="Loading products…">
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
    </div>
  );
}
