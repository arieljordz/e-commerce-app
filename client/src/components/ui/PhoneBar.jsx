/**
 * Fixed to the bottom of the screen on phones: what it costs on the left, the page's one
 * action on the right, and anything urgent above them. Pages that use it are listed in
 * StorefrontLayout, which leaves room for it and hides the navigation bar.
 */
export function PhoneBar({ summary, notice, children }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 space-y-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      {notice}
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">{summary}</div>
        <div className="w-1/2 shrink-0">{children}</div>
      </div>
    </div>
  );
}
