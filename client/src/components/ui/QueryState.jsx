import { PageLoading } from './PageLoading.jsx';
import { FormAlert } from './FormAlert.jsx';
import { Button } from './Button.jsx';
import { EmptyIcon, ICON_LG, RetryIcon } from './icons.js';

/**
 * Loading and error states for a TanStack Query result. Renders children(data)
 * once data is available.
 */
export function QueryState({ query, loadingLabel, children }) {
  if (query.isPending) return <PageLoading label={loadingLabel} />;
  if (query.isError) {
    return (
      <div className="space-y-3">
        <FormAlert>{query.error.message}</FormAlert>
        <Button variant="secondary" icon={RetryIcon} onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return children(query.data);
}

export function EmptyState({ title, icon: Icon = EmptyIcon, children }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center">
      <Icon size={ICON_LG} className="mx-auto mb-2 text-slate-400" />
      <p className="font-medium text-slate-900">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  );
}
