import { NavLink } from 'react-router';
import { useUnreadCount } from './queries.js';
import { ICON_MD, NotificationsIcon } from '../../components/ui/icons.js';

/** Header link to the notifications page with the unread count. `icon` adds a bell before the text. */
// `compact` hides the word from lg up (icon-only header); it stays for screen readers.
export function NotificationsLink({
  to = '/account/notifications',
  className,
  icon = false,
  compact = false,
}) {
  const unread = useUnreadCount();
  const count = unread.data ?? 0;
  return (
    <NavLink to={to} title={compact ? 'Notifications' : undefined} className={className}>
      {icon && <NotificationsIcon size={ICON_MD} className="shrink-0" />}
      {compact ? <span className="lg:sr-only">Notifications</span> : 'Notifications'}
      {count > 0 && (
        <span className="ml-1 rounded-full bg-red-600 px-1.5 py-0.5 text-xs text-on-dark">
          {count > 99 ? '99+' : count}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </NavLink>
  );
}
