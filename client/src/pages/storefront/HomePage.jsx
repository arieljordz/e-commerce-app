import { Link } from 'react-router';
import { useCategories, useProducts } from '../../features/catalog/queries.js';
import { ProductGrid } from '../../components/catalog/ProductCard.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';

const NEWEST = { sort: 'newest', limit: 8 };

export function HomePage() {
  const categories = useCategories();
  const newest = useProducts(NEWEST);

  return (
    <div className="space-y-12">
      <section className="rounded-2xl bg-slate-900 px-6 py-12 text-white sm:px-10">
        <h1 className="text-3xl font-bold tracking-tight">Welcome</h1>
        <p className="mt-2 max-w-xl text-slate-300">
          Everyday essentials, delivered nationwide. Pay online or cash on delivery.
        </p>
        <Link
          to="/products"
          className="mt-6 inline-block rounded-md bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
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
                      className="inline-block rounded-full border border-slate-300 px-4 py-1.5 text-sm hover:border-slate-900"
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
          <Link to="/products" className="text-sm underline">
            View all
          </Link>
        </div>
        <QueryState query={newest} loadingLabel="Loading products…">
          {({ data }) =>
            data.length ? (
              <ProductGrid products={data} />
            ) : (
              <EmptyState title="No products yet">Check back soon.</EmptyState>
            )
          }
        </QueryState>
      </section>
    </div>
  );
}
