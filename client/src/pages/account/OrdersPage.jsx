import { Link, useSearchParams } from 'react-router';
import { useOrders } from '../../features/orders/queries.js';
import { ICON_SM, OrdersIcon } from '../../components/ui/icons.js';
import {
  ORDER_STATUS_ICONS,
  STATUS_TONES,
  formatDateTime,
  orderStatusLabel,
} from '../../features/orders/orderStatus.js';
import { buttonClass } from '../../components/ui/buttonClass.js';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { formatPHP } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';

export function StatusPill({ status }) {
  const Icon = ORDER_STATUS_ICONS[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONES[status] ?? 'bg-blue-50 text-blue-800'}`}
    >
      {Icon && <Icon size={ICON_SM} className="shrink-0" />}
      {orderStatusLabel(status)}
    </span>
  );
}

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const orders = useOrders({ page, limit: 10 });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Orders</h1>
      <QueryState query={orders} loadingLabel="Loading your orders…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-4">
              <ul className="space-y-3">
                {data.map((order) => (
                  <li
                    key={order.orderNumber}
                    className="relative flex gap-4 rounded-xl border border-slate-200 p-4 transition hover:border-fern hover:shadow-lift sm:items-center sm:p-5"
                  >
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100 sm:h-20 sm:w-20">
                      {order.firstItem?.imageUrl && (
                        <img
                          src={imageUrl(order.firstItem.imageUrl, { width: 112 })}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/account/orders/${order.orderNumber}`}
                          className="font-semibold after:absolute after:inset-0"
                        >
                          {order.orderNumber}
                        </Link>
                        <StatusPill status={order.status} />
                      </div>
                      <p className="truncate text-sm text-slate-600">
                        {order.firstItem?.productName}
                        {order.lineCount > 1 && ` and ${order.lineCount - 1} more`}
                      </p>
                      <p className="text-xs text-slate-500">{formatDateTime(order.placedAt)}</p>
                    </div>
                    <p className="font-semibold tabular-nums">{formatPHP(order.totalCentavos)}</p>
                  </li>
                ))}
              </ul>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(p) => setParams(p > 1 ? { page: String(p) } : {})}
              />
            </div>
          ) : (
            <EmptyState icon={OrdersIcon} title="No orders yet">
              <Link to="/products" className={buttonClass({ className: 'mt-3' })}>
                Start shopping
              </Link>
            </EmptyState>
          )
        }
      </QueryState>
    </div>
  );
}
