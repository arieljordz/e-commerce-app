import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getDashboard } from '../../services/adminOpsApi.js';
import { ORDER_STATUS_LABELS } from '../../features/orders/orderStatus.js';
import { Panel } from '../../components/ui/Fields.jsx';
import { QueryState } from '../../components/ui/QueryState.jsx';
import { formatPHP } from '../../utils/money.js';

function Stat({ label, value, detail, to }) {
  const body = (
    <>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {detail && <p className="text-xs text-slate-500">{detail}</p>}
    </>
  );
  const box = 'block rounded-lg border border-slate-200 bg-white p-4';
  return to ? (
    <Link to={to} className={`${box} hover:border-slate-400`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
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
            <section aria-label="Sales" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Sales today"
                value={formatPHP(d.today.salesCentavos)}
                detail={`${d.today.orders} ${d.today.orders === 1 ? 'order' : 'orders'}`}
              />
              <Stat
                label="Last 7 days"
                value={formatPHP(d.last7Days.salesCentavos)}
                detail={`${d.last7Days.orders} orders`}
              />
              <Stat
                label="COD not yet collected"
                value={formatPHP(d.unpaidCod.totalCentavos)}
                detail={`${d.unpaidCod.count} orders`}
              />
              <Stat
                label="To process"
                value={d.toProcess}
                detail="New orders waiting"
                to="/admin/orders?status=placed"
              />
            </section>

            <section aria-label="Needs attention" className="grid gap-3 sm:grid-cols-3">
              <Stat
                label="Refunds to issue"
                value={d.refundsPending}
                to="/admin/orders?paymentStatus=refund_pending"
              />
              <Stat label="Reviews to approve" value={d.pendingReviews} to="/admin/reviews" />
              <Stat label="Low-stock SKUs" value={d.lowStock.total} to="/admin/inventory" />
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="Orders by status">
                <ul className="divide-y divide-slate-100 text-sm">
                  {Object.entries(d.ordersByStatus).map(([status, count]) => (
                    <li key={status} className="flex justify-between py-1.5">
                      <Link to={`/admin/orders?status=${status}`} className="hover:underline">
                        {ORDER_STATUS_LABELS[status] ?? status}
                      </Link>
                      <span className="tabular-nums">{count}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel title="Lowest stock">
                {d.lowStock.items.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {d.lowStock.items.map((v) => (
                      <li key={v.variantId} className="flex justify-between gap-2 py-1.5">
                        <Link to={`/admin/products/${v.productId}`} className="hover:underline">
                          {v.productName}{' '}
                          <span className="font-mono text-xs text-slate-500">{v.sku}</span>
                        </Link>
                        <span className="tabular-nums">{v.stockOnHand}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-600">Nothing is low on stock.</p>
                )}
              </Panel>
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}
