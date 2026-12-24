import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listLowStock, listMovements } from '../../services/adminInventoryApi.js';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { Panel } from '../../components/ui/Fields.jsx';

const TYPE_LABELS = {
  initial: 'Opening stock',
  restock: 'Restock',
  adjustment: 'Correction',
  order_placed: 'Order placed',
  order_cancelled: 'Order cancelled',
  return_received: 'Return received',
};

const positiveInt = (value) => Math.max(1, Number.parseInt(value ?? '1', 10) || 1);
const optionsText = (optionValues) => optionValues.map((o) => o.value).join(' / ');

function LowStockTable({ page, onPage }) {
  const query = useQuery({
    queryKey: ['admin', 'inventory', 'low-stock', page],
    queryFn: () => listLowStock({ page, limit: 20 }),
    placeholderData: keepPreviousData,
  });
  return (
    <QueryState query={query} loadingLabel="Loading low stock…">
      {({ data, meta }) =>
        data.length ? (
          <div className="space-y-3">
            <div className="@container relative overflow-x-auto">
              <table className="stack-table stack-table-flush w-full text-left text-sm">
                <thead className="text-xs text-slate-600 uppercase">
                  <tr>
                    <th scope="col" className="px-2 py-2">
                      Product
                    </th>
                    <th scope="col" className="px-2 py-2">
                      SKU
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      In stock
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Alert at
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.map((row) => (
                    <tr key={row.variantId}>
                      <td className="px-2 py-2">
                        <Link
                          to={`/admin/products/${row.productId}`}
                          className="inline-flex min-h-11 items-center font-medium hover:underline md:min-h-0 md:font-normal"
                        >
                          {row.productName}
                        </Link>
                        {row.optionValues.length > 0 && (
                          <span className="block text-xs text-slate-500">
                            {optionsText(row.optionValues)}
                          </span>
                        )}
                      </td>
                      <td
                        data-label="SKU"
                        className="px-2 py-2 font-mono text-xs break-all md:break-normal"
                      >
                        {row.sku}
                      </td>
                      <td
                        data-label="In stock"
                        className={`px-2 py-2 text-right font-medium tabular-nums ${row.stockOnHand === 0 ? 'text-red-700' : 'text-amber-700'}`}
                      >
                        {row.stockOnHand === 0 ? 'Out (0)' : row.stockOnHand}
                      </td>
                      <td
                        data-label="Alert at"
                        className="px-2 py-2 text-right tabular-nums text-slate-600"
                      >
                        {row.lowStockThreshold}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onChange={onPage}
              label="Low stock pages"
            />
          </div>
        ) : (
          <EmptyState title="Nothing is low on stock" />
        )
      }
    </QueryState>
  );
}

function MovementsTable({ type, variantId, page, onPage }) {
  const params = { type: type || undefined, variantId: variantId || undefined, page, limit: 50 };
  const query = useQuery({
    queryKey: ['admin', 'inventory', 'movements', params],
    queryFn: () => listMovements(params),
    placeholderData: keepPreviousData,
  });
  return (
    <QueryState query={query} loadingLabel="Loading stock history…">
      {({ data, meta }) =>
        data.length ? (
          <div className="space-y-3">
            <div className="@container relative overflow-x-auto">
              <table className="stack-table stack-table-flush w-full text-left text-sm">
                <thead className="text-xs text-slate-600 uppercase">
                  <tr>
                    <th scope="col" className="px-2 py-2">
                      When
                    </th>
                    <th scope="col" className="px-2 py-2">
                      Product / SKU
                    </th>
                    <th scope="col" className="px-2 py-2">
                      Type
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Change
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Stock after
                    </th>
                    <th scope="col" className="px-2 py-2">
                      Reason
                    </th>
                    <th scope="col" className="px-2 py-2">
                      By
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.map((m) => (
                    <tr key={m.id}>
                      <td data-label="When" className="px-2 py-2 whitespace-nowrap text-slate-600">
                        {new Date(m.createdAt).toLocaleString('en-PH')}
                      </td>
                      <td data-main className="px-2 py-2">
                        {m.productName ? (
                          <Link
                            to={`/admin/products/${m.productId}`}
                            className="inline-flex min-h-11 items-center font-medium hover:underline md:min-h-0 md:font-normal"
                          >
                            {m.productName}
                          </Link>
                        ) : (
                          'Deleted product'
                        )}
                        <span className="block font-mono text-xs break-all text-slate-500 md:break-normal">
                          {m.sku}
                        </span>
                      </td>
                      <td data-label="Type" className="px-2 py-2 whitespace-nowrap">
                        {TYPE_LABELS[m.type] ?? m.type}
                      </td>
                      <td
                        data-label="Change"
                        className={`px-2 py-2 text-right font-medium tabular-nums ${m.quantityDelta < 0 ? 'text-red-700' : 'text-emerald-700'}`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td data-label="Stock after" className="px-2 py-2 text-right tabular-nums">
                        {m.stockAfter ?? '—'}
                      </td>
                      <td data-label="Reason" className="px-2 py-2 text-slate-700">
                        {m.reason ?? '—'}
                      </td>
                      <td
                        data-label="By"
                        className="px-2 py-2 break-all text-slate-600 md:break-normal"
                      >
                        {m.actorEmail ?? 'System'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onChange={onPage}
              label="Stock history pages"
            />
          </div>
        ) : (
          <EmptyState title="No stock changes found" />
        )
      }
    </QueryState>
  );
}

export function AdminInventoryPage() {
  const [params, setParams] = useSearchParams();
  const type = Object.hasOwn(TYPE_LABELS, params.get('type')) ? params.get('type') : '';
  const variantId = /^[a-f\d]{24}$/i.test(params.get('variantId') ?? '')
    ? params.get('variantId')
    : '';
  const lowPage = positiveInt(params.get('lowPage'));
  const page = positiveInt(params.get('page'));

  function update(changes) {
    const next = { type, variantId, lowPage, page, ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value && value !== 1) search.set(key, String(value));
    }
    setParams(search);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Inventory</h1>

      <Panel
        title="Low stock"
        description="Active variants at or below their low-stock alert level. Restock from the product's Variants panel."
      >
        <LowStockTable page={lowPage} onPage={(p) => update({ lowPage: p })} />
      </Panel>

      <Panel
        title="Stock history"
        description="Every stock change is recorded here and cannot be edited."
        actions={
          <label className="flex items-center gap-2 text-sm">
            Type
            <select
              value={type}
              onChange={(e) => update({ type: e.target.value, page: 1 })}
              className="min-h-11 rounded-md border border-field px-2 py-1.5 text-sm sm:min-h-0"
            >
              <option value="">All</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        }
      >
        {variantId && (
          <p className="mb-3 text-sm text-slate-700">
            Showing one variant only.{' '}
            <button
              type="button"
              className="underline"
              onClick={() => update({ variantId: '', page: 1 })}
            >
              Show all variants
            </button>
          </p>
        )}
        <MovementsTable
          type={type}
          variantId={variantId}
          page={page}
          onPage={(p) => update({ page: p })}
        />
      </Panel>
    </div>
  );
}
