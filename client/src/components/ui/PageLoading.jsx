import { Spinner } from './Spinner.jsx';

export function PageLoading({ label = 'Loading…' }) {
  return (
    <div
      role="status"
      className="flex min-h-[30vh] items-center justify-center text-sm text-slate-500"
    >
      <Spinner className="mr-2 border-slate-200 border-t-fern" />
      {label}
    </div>
  );
}
