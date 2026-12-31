import { Button } from '../../components/ui/Button.jsx';

const BAR =
  'flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-center text-sm';

/**
 * A bar above the page, in the normal flow so it never covers anything. The live region is
 * always present, so screen readers announce the message that is put in it.
 */
export function NoticeBar({ message, className, action }) {
  return (
    <div className={message ? `${BAR} ${className}` : undefined}>
      <div role="status" aria-live="polite">
        {message}
      </div>
      {message && action && (
        <Button variant="secondary" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
