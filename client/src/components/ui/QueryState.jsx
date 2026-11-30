import { PageLoading } from './PageLoading.jsx';
import { FormAlert } from './FormAlert.jsx';
import { Button } from './Button.jsx';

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
        <Button variant="secondary" onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return children(query.data);
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="font-medium text-slate-900">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  );
}
