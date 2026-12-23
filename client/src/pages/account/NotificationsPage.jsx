import { Link, useSearchParams } from 'react-router';
import { useMarkRead, useNotifications } from '../../features/notifications/queries.js';
import { formatDateTime } from '../../features/orders/orderStatus.js';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { MarkReadIcon, NotificationsIcon } from '../../components/ui/icons.js';

/** Notifications of the signed-in user. Used under /account and /admin. */
export function NotificationsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const notifications = useNotifications({ page, limit: 20 });
  const markRead = useMarkRead();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Notifications</h1>
        {notifications.data?.meta.unreadCount > 0 && (
          <Button
            icon={MarkReadIcon}
            variant="secondary"
            loading={markRead.isPending && !markRead.variables}
            onClick={() => markRead.mutate(undefined)}
          >
            Mark all as read
          </Button>
        )}
      </div>
      <FormAlert>{markRead.error?.message}</FormAlert>
      <QueryState query={notifications} loadingLabel="Loading notifications…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-3">
              <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
                {data.map((n) => (
                  <li
                    key={n.id}
                    className={`flex flex-wrap items-start justify-between gap-3 p-4 ${n.readAt ? '' : 'bg-mint'}`}
                  >
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold">
                        {!n.readAt && <span className="sr-only">Unread: </span>}
                        {n.link ? (
                          <Link
                            to={n.link}
                            className="hover:underline"
                            onClick={() => !n.readAt && markRead.mutate(n.id)}
                          >
                            {n.title}
                          </Link>
                        ) : (
                          n.title
                        )}
                      </p>
                      {n.body && <p className="text-slate-700">{n.body}</p>}
                      <p className="text-xs text-slate-500">{formatDateTime(n.createdAt)}</p>
                    </div>
                    {!n.readAt && (
                      <Button
                        variant="link"
                        className="text-xs"
                        onClick={() => markRead.mutate(n.id)}
                      >
                        Mark as read<span className="sr-only">: {n.title}</span>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(next) => setParams(next > 1 ? { page: String(next) } : {})}
                label="Notification pages"
              />
            </div>
          ) : (
            <EmptyState icon={NotificationsIcon} title="No notifications yet">
              Order updates and messages from the store appear here.
            </EmptyState>
          )
        }
      </QueryState>
    </div>
  );
}
