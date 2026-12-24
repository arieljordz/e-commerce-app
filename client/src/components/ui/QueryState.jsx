import { PageLoading } from './PageLoading.jsx';
import { FormAlert } from './FormAlert.jsx';
import { Button } from './Button.jsx';
import { EmptyIcon, ICON_LG, RetryIcon } from './icons.js';

/**
 * Loading and error states for a TanStack Query result. Renders children(data)
 * once data is available. `skeleton` replaces the spinner with a placeholder in the shape
 * of the content; the loading label is still announced.
 */
export function QueryState({ query, loadingLabel, skeleton, children }) {
  if (query.isPending && skeleton) {
    return (
      <div role="status">
        <span className="sr-only">{loadingLabel}</span>
        {skeleton}
      </div>
    );
  }
  if (query.isPending) return <PageLoading label={loadingLabel} />;
  if (query.isError) return <QueryError query={query} />;
  return children(query.data);
}

/** A failed load, with a way to retry it. Pages that don't use QueryState render it directly. */
export function QueryError({ query }) {
  return (
    <div className="space-y-3">
      <FormAlert>{query.error.message}</FormAlert>
      <Button
        variant="secondary"
        icon={RetryIcon}
        loading={query.isFetching}
        loadingText="Trying again…"
        onClick={() => query.refetch()}
      >
        Try again
      </Button>
    </div>
  );
}

export function EmptyState({ title, icon: Icon = EmptyIcon, children }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
      <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-mint text-fern">
        <Icon size={ICON_LG} />
      </span>
      <p className="font-semibold text-slate-900">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  );
}
