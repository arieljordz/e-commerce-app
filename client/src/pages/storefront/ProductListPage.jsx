import { useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCategories, useProducts } from '../../features/catalog/queries.js';
import { ProductGrid } from '../../components/catalog/ProductCard.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { Button } from '../../components/ui/Button.jsx';

const SORT_OPTIONS = [
  { value: '', label: 'Recommended' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'name', label: 'Name' },
];
const PAGE_SIZE = 24;

function wholePesos(value) {
  return /^\d{1,7}$/.test(value ?? '') ? value : '';
}

/** Filters live in the URL so results can be shared and survive reloads. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get('q') ?? '',
    category: params.get('category') ?? '',
    minPrice: wholePesos(params.get('minPrice')),
    maxPrice: wholePesos(params.get('maxPrice')),
    sort: SORT_OPTIONS.some((o) => o.value === params.get('sort')) ? params.get('sort') : '',
    page: Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1),
  };
  function update(changes) {
    const next = { ...filters, page: 1, ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value && !(key === 'page' && value === 1)) search.set(key, String(value));
    }
    setParams(search);
  }
  return [filters, update];
}

function findCategoryName(tree, slug) {
  for (const node of tree ?? []) {
    if (node.slug === slug) return node.name;
    const child = node.children.find((c) => c.slug === slug);
    if (child) return child.name;
  }
  return null;
}

function PriceFilter({ filters, onApply }) {
  const [min, setMin] = useState(filters.minPrice);
  const [max, setMax] = useState(filters.maxPrice);
  const id = useId();

  const invalid = min && max && Number(min) > Number(max);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) onApply({ minPrice: min, maxPrice: max });
      }}
      className="space-y-2"
    >
      <fieldset>
        <legend className="text-sm font-semibold">Price (₱)</legend>
        <div className="mt-2 flex items-center gap-2">
          <label htmlFor={`${id}-min`} className="sr-only">
            Minimum price in pesos
          </label>
          <input
            id={`${id}-min`}
            inputMode="numeric"
            pattern="\d*"
            placeholder="Min"
            value={min}
            onChange={(e) => setMin(e.target.value.replace(/\D/g, '').slice(0, 7))}
            className="min-h-11 w-full min-w-0 rounded-md border border-slate-300 px-2 text-sm md:min-h-9"
          />
          <span aria-hidden="true">–</span>
          <label htmlFor={`${id}-max`} className="sr-only">
            Maximum price in pesos
          </label>
          <input
            id={`${id}-max`}
            inputMode="numeric"
            pattern="\d*"
            placeholder="Max"
            value={max}
            onChange={(e) => setMax(e.target.value.replace(/\D/g, '').slice(0, 7))}
            className="min-h-11 w-full min-w-0 rounded-md border border-slate-300 px-2 text-sm md:min-h-9"
          />
        </div>
      </fieldset>
      {invalid && (
        <p role="alert" className="text-xs text-red-700">
          Minimum must not exceed maximum.
        </p>
      )}
      <Button type="submit" variant="secondary" className="w-full" disabled={invalid}>
        Apply price
      </Button>
    </form>
  );
}

export function ProductListPage() {
  const [filters, updateFilters] = useFilters();
  // Phones: filters sit behind a button so products come first. Always shown from md.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const update = (changes) => {
    updateFilters(changes);
    if (!('sort' in changes) && !('page' in changes)) setFiltersOpen(false);
  };
  const categories = useCategories();
  const apiParams = useMemo(
    () => ({
      q: filters.q || undefined,
      category: filters.category || undefined,
      minPrice: filters.minPrice || undefined,
      maxPrice: filters.maxPrice || undefined,
      sort: filters.sort || undefined,
      page: filters.page,
      limit: PAGE_SIZE,
    }),
    [filters.q, filters.category, filters.minPrice, filters.maxPrice, filters.sort, filters.page],
  );
  const products = useProducts(apiParams);

  const categoryName = findCategoryName(categories.data, filters.category);
  const title = filters.q
    ? `Results for “${filters.q}”`
    : (categoryName ?? (filters.category ? 'Category' : 'All products'));
  const hasFilters = filters.q || filters.category || filters.minPrice || filters.maxPrice;
  const activeFilters = [filters.category, filters.minPrice || filters.maxPrice].filter(
    Boolean,
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {products.data && (
            <p className="text-sm text-slate-600" aria-live="polite">
              {products.data.meta.total} {products.data.meta.total === 1 ? 'product' : 'products'}
            </p>
          )}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="product-filters"
            onClick={() => setFiltersOpen((open) => !open)}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-medium hover:border-fern hover:bg-mint md:hidden"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            Filters
            {activeFilters > 0 && (
              <span className="rounded-full bg-volt px-1.5 text-xs font-semibold text-pine">
                {activeFilters}
                <span className="sr-only"> active</span>
              </span>
            )}
          </button>
          <label htmlFor="sort" className="ml-auto text-sm text-slate-600 sm:ml-0">
            Sort by
          </label>
          <select
            id="sort"
            value={filters.sort}
            onChange={(e) => update({ sort: e.target.value })}
            className="min-h-11 min-w-0 rounded-md border border-slate-300 px-2 text-sm md:min-h-10"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-8 md:grid-cols-[200px_1fr]">
        <aside
          id="product-filters"
          aria-label="Filters"
          className={`${filtersOpen ? 'block' : 'hidden'} space-y-6 rounded-lg border border-slate-200 p-4 md:block md:rounded-none md:border-0 md:p-0`}
        >
          <nav aria-label="Categories">
            <h2 className="text-sm font-semibold">Categories</h2>
            <ul className="mt-2 space-y-1 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => update({ category: '' })}
                  aria-current={!filters.category ? 'true' : undefined}
                  className={`block w-full py-1.5 text-left md:py-0.5 ${
                    !filters.category ? 'font-semibold' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All
                </button>
              </li>
              {(categories.data ?? []).map((category) => (
                <li key={category.id}>
                  <CategoryButton category={category} current={filters.category} update={update} />
                  {category.children.length > 0 && (
                    <ul className="mt-1 ml-3 space-y-1">
                      {category.children.map((child) => (
                        <li key={child.id}>
                          <CategoryButton
                            category={child}
                            current={filters.category}
                            update={update}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          {/* Remounts when the URL's prices change, so the inputs follow it. */}
          <PriceFilter
            key={`${filters.minPrice}-${filters.maxPrice}`}
            filters={filters}
            onApply={update}
          />
          {hasFilters && (
            <Button
              variant="link"
              onClick={() => update({ q: '', category: '', minPrice: '', maxPrice: '' })}
            >
              Clear all filters
            </Button>
          )}
        </aside>

        <section aria-label="Products" className="space-y-8">
          <QueryState query={products} loadingLabel="Loading products…">
            {({ data, meta }) =>
              data.length ? (
                <>
                  <ProductGrid products={data} />
                  <Pagination
                    page={meta.page}
                    totalPages={meta.totalPages}
                    onChange={(page) => {
                      update({ ...filters, page });
                      window.scrollTo?.({ top: 0 });
                    }}
                  />
                </>
              ) : (
                <EmptyState title="No products found">
                  {hasFilters
                    ? 'Try removing a filter or searching for something else.'
                    : 'Check back soon.'}
                </EmptyState>
              )
            }
          </QueryState>
        </section>
      </div>
    </div>
  );
}

function CategoryButton({ category, current, update }) {
  const active = current === category.slug;
  return (
    <button
      type="button"
      onClick={() => update({ category: category.slug })}
      aria-current={active ? 'true' : undefined}
      className={`block w-full py-1.5 text-left md:py-0.5 ${
        active ? 'font-semibold' : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      {category.name}
    </button>
  );
}
