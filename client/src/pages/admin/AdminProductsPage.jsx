import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAdminProducts } from '../../features/admin-catalog/queries.js';
import { Button } from '../../components/ui/Button.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { StatusBadge } from '../../components/ui/Fields.jsx';
import { formatPriceRange } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';
import { AddIcon, ICON_SM } from '../../components/ui/icons.js';

const STATUSES = ['', 'draft', 'active', 'archived'];

export function AdminProductsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = STATUSES.includes(params.get('status')) ? params.get('status') : '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const [search, setSearch] = useState(q);
  const products = useAdminProducts({
    q: q || undefined,
    status: status || undefined,
    page,
    limit: 20,
  });

  function update(changes) {
    const next = { q, status, page: 1, ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value && !(key === 'page' && value === 1)) search.set(key, String(value));
    }
    setParams(search);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Products</h1>
        <Link
          to="/admin/products/new"
          className="inline-flex items-center gap-2 rounded-md bg-volt px-4 py-2 text-sm font-semibold text-pine hover:bg-volt-strong"
        >
          <AddIcon size={ICON_SM} className="shrink-0" />
          New product
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            update({ q: search.trim() });
          }}
          className="flex gap-2"
        >
          <label htmlFor="admin-product-search" className="sr-only">
            Search by name or SKU
          </label>
          <input
            id="admin-product-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or exact SKU"
            className="min-h-11 min-w-0 rounded-md border border-field px-3 py-1.5 text-sm sm:min-h-0"
          />
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <label className="flex items-center gap-2 text-sm">
          Status
          <select
            value={status}
            onChange={(e) => update({ status: e.target.value })}
            className="min-h-11 rounded-md border border-field px-2 py-1.5 text-sm sm:min-h-0"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s ? s[0].toUpperCase() + s.slice(1) : 'All'}
              </option>
            ))}
          </select>
        </label>
      </div>

      <QueryState query={products} loadingLabel="Loading products…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-4">
              <div className="@container relative overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="stack-table w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Product
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Price
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Updated
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.map((product) => (
                      <tr key={product.id}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-100">
                              {product.images[0] && (
                                <img
                                  src={imageUrl(product.images[0].url, { width: 80 })}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <Link
                              to={`/admin/products/${product.id}`}
                              className="flex min-h-11 min-w-0 items-center font-medium break-words hover:underline md:min-h-0"
                            >
                              {product.name}
                            </Link>
                          </div>
                        </td>
                        <td data-label="Status" className="px-4 py-3">
                          <StatusBadge status={product.status} />
                        </td>
                        <td data-label="Price" className="px-4 py-3 whitespace-nowrap">
                          {formatPriceRange(product.priceMinCentavos, product.priceMaxCentavos) ||
                            '—'}
                        </td>
                        <td
                          data-label="Updated"
                          className="px-4 py-3 whitespace-nowrap text-slate-600"
                        >
                          {new Date(product.updatedAt).toLocaleDateString('en-PH')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(p) => update({ page: p })}
              />
            </div>
          ) : (
            <EmptyState title={q || status ? 'No matching products' : 'No products yet'}>
              {!q && !status && 'Create your first product to start selling.'}
            </EmptyState>
          )
        }
      </QueryState>
    </div>
  );
}
