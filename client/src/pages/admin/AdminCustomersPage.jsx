import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCustomer, listCustomers, setCustomerStatus } from '../../services/adminOpsApi.js';
import { useListParams } from '../../features/admin-ops/useListParams.js';
import { formatDateTime, paymentStatusLabel } from '../../features/orders/orderStatus.js';
import { AddressLines } from '../../features/orders/AddressForm.jsx';
import { StatusPill } from '../account/OrdersPage.jsx';
import { Panel, SelectField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryError, QueryState } from '../../components/ui/QueryState.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { formatPHP } from '../../utils/money.js';
import { BackIcon, ICON_SM, SearchIcon } from '../../components/ui/icons.js';

export function AdminCustomersPage() {
  const [filters, update] = useListParams({ q: true, status: ['active', 'inactive'] });
  const [search, setSearch] = useState(filters.q);
  const params = { ...filters, limit: 20 };
  const customers = useQuery({
    queryKey: ['admin', 'customers', params],
    queryFn: () => listCustomers(params),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
      <div className="flex flex-wrap items-end gap-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: search.trim() });
          }}
        >
          <TextField
            label="Name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button icon={SearchIcon} type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <SelectField
          label="Status"
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </SelectField>
      </div>
      <QueryState query={customers} loadingLabel="Loading customers…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-3">
              <div className="@container relative overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="stack-table w-full text-left text-sm">
                  <thead className="text-xs text-slate-600 uppercase">
                    <tr>
                      <th scope="col" className="px-3 py-2">
                        Customer
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Orders
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Spent
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Joined
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2">
                          <Link
                            to={`/admin/customers/${c.id}`}
                            className="inline-flex min-h-11 items-center font-medium break-words hover:underline md:min-h-0"
                          >
                            {c.name}
                          </Link>
                          {!c.isActive && (
                            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                              Deactivated
                            </span>
                          )}
                          <span className="block text-xs break-all text-slate-500">{c.email}</span>
                        </td>
                        <td data-label="Orders" className="px-3 py-2 text-right tabular-nums">
                          {c.orderCount}
                        </td>
                        <td data-label="Spent" className="px-3 py-2 text-right tabular-nums">
                          {formatPHP(c.totalSpentCentavos)}
                        </td>
                        <td data-label="Joined" className="px-3 py-2 text-slate-600">
                          {formatDateTime(c.createdAt)}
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
                label="Customer pages"
              />
            </div>
          ) : (
            <EmptyState title="No customers found" />
          )
        }
      </QueryState>
    </div>
  );
}

export function AdminCustomerDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const key = ['admin', 'customer', id];
  const customer = useQuery({ queryKey: key, queryFn: () => getCustomer(id) });
  const toggle = useMutation({
    mutationFn: (isActive) => setCustomerStatus(id, isActive),
    onSuccess: (updated) => {
      queryClient.setQueryData(key, updated);
      queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] });
    },
  });

  if (customer.isPending) return <PageLoading label="Loading customer…" />;
  if (customer.isError && !customer.data) {
    if ([400, 404].includes(customer.error.status)) return <NotFoundPage />;
    return <QueryError query={customer} />;
  }
  const c = customer.data;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          to="/admin/customers"
          className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-600 md:min-h-0 hover:underline"
        >
          <BackIcon size={ICON_SM} className="shrink-0" />
          Customers
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{c.name}</h1>
        <p className="text-sm text-slate-600">
          {c.email}
          {c.phone && ` · ${c.phone}`} · joined {formatDateTime(c.createdAt)}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel
          title="Recent orders"
          description={`${c.orderCount} orders · ${formatPHP(c.totalSpentCentavos)} spent`}
        >
          {c.recentOrders.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {c.recentOrders.map((o) => (
                <li
                  key={o.orderNumber}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span>
                    <Link
                      to={`/admin/orders/${o.orderNumber}`}
                      className="inline-flex min-h-11 items-center font-medium hover:underline md:min-h-0"
                    >
                      {o.orderNumber}
                    </Link>
                    <span className="block text-xs text-slate-500">
                      {formatDateTime(o.placedAt)} · {paymentStatusLabel(o.paymentStatus)}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <StatusPill status={o.status} />
                    <span className="tabular-nums">{formatPHP(o.totalCentavos)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">No orders yet.</p>
          )}
        </Panel>
        <div className="space-y-6">
          <Panel title="Account">
            <p className="text-sm">{c.isActive ? 'Active' : 'Deactivated — cannot sign in.'}</p>
            <FormAlert>{toggle.error?.message}</FormAlert>
            {toggle.isSuccess && (
              <FormAlert tone="success">
                {c.isActive ? 'Account reactivated.' : 'Account deactivated.'}
              </FormAlert>
            )}
            <Button
              variant="secondary"
              loading={toggle.isPending}
              onClick={() => toggle.mutate(!c.isActive)}
            >
              {c.isActive ? 'Deactivate account' : 'Reactivate account'}
            </Button>
            {c.isActive && (
              <p className="text-xs text-slate-500">
                Deactivating signs the customer out on every device.
              </p>
            )}
          </Panel>
          <Panel title="Addresses">
            {c.addresses.length ? (
              <ul className="space-y-3">
                {c.addresses.map((a) => (
                  <li key={a.id}>
                    <AddressLines address={a} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-600">No saved addresses.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
