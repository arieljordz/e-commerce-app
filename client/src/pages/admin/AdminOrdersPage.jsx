import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listAdminOrders } from '../../services/adminOpsApi.js';
import { useListParams } from '../../features/admin-ops/useListParams.js';
import {
  formatDateTime,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_ICONS,
  PAYMENT_STATUS_LABELS,
  paymentStatusLabel,
} from '../../features/orders/orderStatus.js';
import { StatusPill } from '../account/OrdersPage.jsx';
import { SelectField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { formatPHP } from '../../utils/money.js';
import { ClearIcon, FiltersIcon, ICON_SM, SearchIcon } from '../../components/ui/icons.js';

function PaymentCell({ order }) {
  const Icon = PAYMENT_STATUS_ICONS[order.paymentStatus];
  return (
    <span className="inline-flex items-start gap-1.5">
      {Icon && <Icon size={ICON_SM} className="mt-px shrink-0 text-slate-500" />}
      <span>
        {order.paymentMethod === 'cod' ? 'COD' : 'Online'} ·{' '}
        {paymentStatusLabel(order.paymentStatus)}
      </span>
    </span>
  );
}

const STATUSES = Object.keys(ORDER_STATUS_LABELS);
const PAYMENT_STATUSES = Object.keys(PAYMENT_STATUS_LABELS);
const FILTERS_ID = 'order-filters';

export function AdminOrdersPage() {
  const [filters, update] = useListParams({
    status: STATUSES,
    paymentStatus: PAYMENT_STATUSES,
    paymentMethod: ['cod', 'online'],
    q: true,
  });
  const [search, setSearch] = useState(filters.q);
  const [showFilters, setShowFilters] = useState(false);
  const activeFilters = [filters.status, filters.paymentStatus, filters.paymentMethod].filter(
    Boolean,
  ).length;
  const params = { ...filters, limit: 20 };
  const orders = useQuery({
    queryKey: ['admin', 'orders', params],
    queryFn: () => listAdminOrders(params),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Orders</h1>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <form
          className="flex items-end gap-2 sm:col-span-2 lg:col-span-1"
          onSubmit={(event) => {
            event.preventDefault();
            update({ q: search.trim() });
          }}
        >
          <TextField
            label="Order number or email"
            className="min-w-0 flex-1"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button icon={SearchIcon} type="submit" variant="secondary">
            Search
          </Button>
        </form>
        {/* Phones: the three filters fold away behind a button that shows how many are set. */}
        <div className="flex items-center justify-between gap-3 sm:hidden">
          <Button
            icon={FiltersIcon}
            variant="secondary"
            aria-expanded={showFilters}
            aria-controls={FILTERS_ID}
            onClick={() => setShowFilters((open) => !open)}
          >
            {showFilters ? 'Hide filters' : 'Filters'}
            {activeFilters > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="ml-2 rounded-full bg-volt px-2 text-xs font-semibold text-pine"
                >
                  {activeFilters}
                </span>
                <span className="sr-only">, {activeFilters} active</span>
              </>
            )}
          </Button>
          {activeFilters > 0 && (
            <Button
              icon={ClearIcon}
              variant="link"
              className="min-h-11"
              onClick={() => update({ status: '', paymentStatus: '', paymentMethod: '' })}
            >
              Clear filters
            </Button>
          )}
        </div>
        <div id={FILTERS_ID} className={`${showFilters ? 'grid gap-3' : 'hidden'} sm:contents`}>
          <SelectField
            label="Status"
            value={filters.status}
            onChange={(e) => update({ status: e.target.value })}
          >
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Payment"
            value={filters.paymentStatus}
            onChange={(e) => update({ paymentStatus: e.target.value })}
          >
            <option value="">All payment states</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PAYMENT_STATUS_LABELS[s]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Method"
            value={filters.paymentMethod}
            onChange={(e) => update({ paymentMethod: e.target.value })}
          >
            <option value="">COD and online</option>
            <option value="cod">Cash on delivery</option>
            <option value="online">GCash / Maya</option>
          </SelectField>
        </div>
      </div>

      <QueryState query={orders} loadingLabel="Loading orders…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-3">
              <div className="@container relative overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="stack-table w-full text-left text-sm">
                  <thead className="text-xs text-slate-600 uppercase">
                    <tr>
                      <th scope="col" className="px-3 py-2">
                        Order
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Customer
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Payment
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.map((o) => (
                      <tr key={o.orderNumber}>
                        <td className="px-3 py-2">
                          <Link
                            to={`/admin/orders/${o.orderNumber}`}
                            className="inline-flex min-h-11 items-center font-medium whitespace-nowrap hover:underline md:min-h-0"
                          >
                            {o.orderNumber}
                          </Link>
                          <span className="block text-xs text-slate-500">
                            {formatDateTime(o.placedAt)}
                          </span>
                        </td>
                        <td data-label="Customer" className="max-w-64 px-3 py-2">
                          <span className="block truncate">{o.customer.name}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {o.customer.email}
                          </span>
                        </td>
                        <td data-label="Status" className="px-3 py-2">
                          <StatusPill status={o.status} />
                        </td>
                        <td data-label="Payment" className="px-3 py-2 text-xs">
                          <PaymentCell order={o} />
                        </td>
                        <td data-label="Total" className="px-3 py-2 text-right tabular-nums">
                          {formatPHP(o.totalCentavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(page) => update({ page })}
                label="Order pages"
              />
            </div>
          ) : (
            <EmptyState title="No orders match these filters" />
          )
        }
      </QueryState>
    </div>
  );
}
