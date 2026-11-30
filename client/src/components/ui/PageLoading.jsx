export function PageLoading({ label = 'Loading…' }) {
  return (
    <div
      role="status"
      className="flex min-h-[30vh] items-center justify-center text-sm text-slate-500"
    >
      <span
        aria-hidden="true"
        className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700"
      />
      {label}
    </div>
  );
}
