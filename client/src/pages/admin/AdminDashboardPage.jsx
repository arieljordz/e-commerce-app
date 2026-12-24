import { useId } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getDashboard } from '../../services/adminOpsApi.js';
import { ORDER_STATUS_ICONS, ORDER_STATUS_LABELS } from '../../features/orders/orderStatus.js';
import {
  ICON_LG,
  ICON_SM,
  InventoryIcon,
  OrdersIcon,
  RevenueIcon,
  ReturnedIcon,
  ReviewsIcon,
  WarningIcon,
} from '../../components/ui/icons.js';
import { QueryState } from '../../components/ui/QueryState.jsx';
import { formatPHP } from '../../utils/money.js';

// The normal path an order takes, in order; everything else is an exception.
const FLOW = ['placed', 'processing', 'packed', 'shipped', 'delivered'];
const EXCEPTIONS = ['pending_payment', 'delivery_failed', 'returned', 'cancelled'];

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

const manilaDate = () =>
  new Intl.DateTimeFormat('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Manila',
  }).format(new Date());

function SalesPanel({ d }) {
  return (
    <section
      aria-labelledby="sales-today"
      className="relative overflow-hidden rounded-2xl bg-pine p-6 text-on-dark sm:p-8"
    >
      {/* Decorative neon arc, echoing the storefront hero. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -bottom-24 h-56 w-56 rounded-full border-[14px] border-volt/80"
      />
      <div className="relative grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 id="sales-today" className="flex items-center gap-2 text-sm text-emerald-100">
            <RevenueIcon size={ICON_SM} className="shrink-0 text-volt" />
            Sales today, {manilaDate()}
          </h2>
          <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
            {formatPHP(d.today.salesCentavos)}
          </p>
          <p className="mt-2 text-sm text-emerald-100">from {plural(d.today.orders, 'order')}</p>
        </div>
        <dl className="flex flex-col justify-end gap-4 sm:flex-row sm:flex-wrap sm:content-end sm:justify-start sm:gap-x-6">
          <div className="border-l-2 border-volt pl-3">
            <dt className="text-sm text-emerald-100">Last 7 days</dt>
            <dd className="text-xl font-semibold tabular-nums">
              {formatPHP(d.last7Days.salesCentavos)}
            </dd>
            <dd className="text-xs text-emerald-200">{plural(d.last7Days.orders, 'order')}</dd>
          </div>
          <div className="border-l-2 border-emerald-700 pl-3">
            <dt className="text-sm text-emerald-100">COD not yet collected</dt>
            <dd className="text-xl font-semibold tabular-nums">
              {formatPHP(d.unpaidCod.totalCentavos)}
            </dd>
            <dd className="text-xs text-emerald-200">{plural(d.unpaidCod.count, 'order')}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function QueueItem({ label, count, to, hint, icon: Icon }) {
  const waiting = count > 0;
  const hintId = useId();
  return (
    <li>
      <Link
        to={to}
        aria-label={`${label}: ${count}`}
        aria-describedby={hintId}
        className="group flex items-center justify-between gap-3 rounded-lg px-3 py-3 hover:bg-mint"
      >
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            waiting ? 'bg-mint text-forest' : 'bg-slate-100 text-slate-400'
          }`}
        >
          <Icon size={ICON_LG} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-slate-900 group-hover:text-forest">{label}</span>
          <span id={hintId} className="block text-xs text-slate-500">
            {waiting ? hint : 'Nothing waiting'}
          </span>
        </span>
        <span
          className={`min-w-10 rounded-full px-2.5 py-1 text-center text-sm font-semibold tabular-nums ${
            waiting ? 'bg-volt text-pine' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {count}
        </span>
      </Link>
    </li>
  );
}

function WorkQueue({ d }) {
  const total = d.toProcess + d.refundsPending + d.pendingReviews + d.lowStock.total;
  return (
    <section
      aria-labelledby="work-queue"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <h2 id="work-queue" className="px-3 text-lg font-semibold">
        Needs attention
      </h2>
      <p className="px-3 text-sm text-slate-600">
        {total ? 'Open a queue to work through it.' : 'You are all caught up.'}
      </p>
      <ul className="mt-3 divide-y divide-slate-100">
        <QueueItem
          label="To process"
          icon={OrdersIcon}
          count={d.toProcess}
          hint="New orders to confirm and pack"
          to="/admin/orders?status=placed"
        />
        <QueueItem
          label="Refunds to issue"
          icon={ReturnedIcon}
          count={d.refundsPending}
          hint="Paid orders that were cancelled"
          to="/admin/orders?paymentStatus=refund_pending"
        />
        <QueueItem
          label="Reviews to approve"
          icon={ReviewsIcon}
          count={d.pendingReviews}
          hint="Waiting before they go public"
          to="/admin/reviews"
        />
        <QueueItem
          label="Low-stock SKUs"
          icon={InventoryIcon}
          count={d.lowStock.total}
          hint="At or below their alert level"
          to="/admin/inventory"
        />
      </ul>
    </section>
  );
}

function StatusRow({ status, count, max, tone }) {
  const width = max ? Math.max((count / max) * 100, count ? 4 : 0) : 0;
  const label = ORDER_STATUS_LABELS[status] ?? status;
  const Icon = ORDER_STATUS_ICONS[status];
  return (
    <li>
      <Link
        to={`/admin/orders?status=${status}`}
        className="grid min-h-11 grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-2 rounded px-1 py-2 text-sm hover:bg-mint sm:grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_auto] sm:gap-3 sm:py-1.5 sm:min-h-0"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-slate-700" title={label}>
          {Icon && <Icon size={ICON_SM} className="shrink-0 text-slate-500" />}
          <span className="truncate">{label}</span>
        </span>
        <span aria-hidden="true" className="h-2 rounded-full bg-slate-100">
          <span className={`block h-2 rounded-full ${tone}`} style={{ width: `${width}%` }} />
        </span>
        <span className="min-w-8 text-right font-medium tabular-nums">{count}</span>
      </Link>
    </li>
  );
}

function OrdersByStatus({ counts }) {
  const max = Math.max(0, ...Object.values(counts));
  const known = new Set([...FLOW, ...EXCEPTIONS]);
  const others = Object.keys(counts).filter((s) => !known.has(s));
  return (
    <section
      aria-labelledby="orders-by-status"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      <h2 id="orders-by-status" className="text-lg font-semibold">
        Orders by status
      </h2>
      <p className="text-sm text-slate-600">All orders, in fulfilment order.</p>
      <ol className="mt-4">
        {FLOW.map((s) => (
          <StatusRow key={s} status={s} count={counts[s] ?? 0} max={max} tone="bg-fern" />
        ))}
      </ol>
      <h3 className="mt-5 border-t border-slate-100 pt-4 text-sm font-medium text-slate-600">
        Off the usual path
      </h3>
      <ul className="mt-2">
        {[...EXCEPTIONS, ...others].map((s) => (
          <StatusRow key={s} status={s} count={counts[s] ?? 0} max={max} tone="bg-slate-400" />
        ))}
      </ul>
    </section>
  );
}

function LowestStock({ lowStock }) {
  return (
    <section
      aria-labelledby="lowest-stock"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="lowest-stock" className="flex items-center gap-2 text-lg font-semibold">
          <WarningIcon size={ICON_SM} className="shrink-0 text-amber-600" />
          Lowest stock
        </h2>
        {lowStock.total > lowStock.items.length && (
          <Link
            to="/admin/inventory"
            className="inline-flex min-h-11 items-center text-sm text-fern underline decoration-volt decoration-2 underline-offset-4 hover:text-forest sm:min-h-0"
          >
            See all {lowStock.total}
          </Link>
        )}
      </div>
      {lowStock.items.length ? (
        <ul className="mt-4 space-y-4">
          {lowStock.items.map((v) => {
            const limit = Math.max(v.lowStockThreshold ?? 0, 1);
            const ratio = Math.min(v.stockOnHand / limit, 1);
            const out = v.stockOnHand <= 0;
            const options = (v.optionValues ?? []).map((o) => o.value).join(', ');
            return (
              <li key={v.variantId}>
                <div className="flex items-center justify-between gap-3 text-sm sm:items-start">
                  <Link
                    to={`/admin/products/${v.productId}`}
                    className="flex min-h-11 min-w-0 items-center font-medium hover:text-forest hover:underline sm:min-h-0"
                  >
                    <span className="line-clamp-2 break-words">
                      {v.productName ?? v.sku}
                      {options && <span className="font-normal text-slate-500"> ({options})</span>}
                    </span>
                  </Link>
                  <span
                    className={`shrink-0 tabular-nums ${out ? 'font-semibold text-red-700' : 'text-slate-700'}`}
                  >
                    {out ? 'Out of stock' : `${v.stockOnHand} left`}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="h-1.5 min-w-12 flex-1 rounded-full bg-slate-100"
                  >
                    <span
                      className={`block h-1.5 rounded-full ${out ? 'bg-red-600' : 'bg-amber-500'}`}
                      style={{ width: `${out ? 100 : Math.max(ratio * 100, 6)}%` }}
                    />
                  </span>
                  <span
                    className="max-w-[55%] min-w-0 truncate font-mono text-xs text-slate-500"
                    title={v.sku}
                  >
                    {v.sku}
                  </span>
                </div>
                <span className="sr-only">Alert level {v.lowStockThreshold}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-slate-600">
          Every SKU is above its alert level. Restocks show up here when they are needed.
        </p>
      )}
    </section>
  );
}

export function AdminDashboardPage() {
  const dashboard = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: getDashboard });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
      <QueryState query={dashboard} loadingLabel="Loading summary…">
        {(d) => (
          <div className="space-y-6">
            {/* Explicit minmax(0, …) columns: a plain `grid` sizes its implicit column to
                the widest no-wrap text (long product names, SKUs), overflowing on phones. */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <SalesPanel d={d} />
              <WorkQueue d={d} />
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <OrdersByStatus counts={d.ordersByStatus} />
              <LowestStock lowStock={d.lowStock} />
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}
