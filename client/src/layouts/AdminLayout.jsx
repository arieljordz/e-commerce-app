import { Suspense } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { SkipLink } from '../components/SkipLink.jsx';
import { RouteTitle } from '../components/RouteTitle.jsx';
import { PageLoading } from '../components/ui/PageLoading.jsx';
import { MenuToggle } from '../components/ui/MenuToggle.jsx';
import { useNavMenu } from '../components/ui/useNavMenu.js';
import { useAuth } from '../features/auth/AuthContext.js';
import { SignOutButton } from '../features/auth/SignOutButton.jsx';
import { useStoreName } from '../features/catalog/queries.js';
import { NotificationsLink } from '../features/notifications/NotificationsLink.jsx';
import { useUnreadCount } from '../features/notifications/queries.js';
import { ThemeToggle } from '../features/theme/ThemeToggle.jsx';
import { OfflineNotice } from '../features/pwa/OfflineNotice.jsx';
import {
  CategoriesIcon,
  CustomersIcon,
  DashboardIcon,
  ICON_MD,
  ICON_SM,
  InventoryIcon,
  OrdersIcon,
  ProductsIcon,
  ReviewsIcon,
  SettingsIcon,
  TeamIcon,
  ViewStoreIcon,
  VouchersIcon,
} from '../components/ui/icons.js';

const MENU_ID = 'admin-menu';
const links = [
  { to: '/admin', label: 'Dashboard', icon: DashboardIcon, end: true },
  { to: '/admin/orders', label: 'Orders', icon: OrdersIcon },
  { to: '/admin/products', label: 'Products', icon: ProductsIcon },
  { to: '/admin/categories', label: 'Categories', icon: CategoriesIcon },
  { to: '/admin/inventory', label: 'Inventory', icon: InventoryIcon },
  { to: '/admin/vouchers', label: 'Vouchers', icon: VouchersIcon },
  { to: '/admin/reviews', label: 'Reviews', icon: ReviewsIcon },
  { to: '/admin/customers', label: 'Customers', icon: CustomersIcon },
  { to: '/admin/team', label: 'Team & audit log', icon: TeamIcon },
  { to: '/admin/settings', label: 'Settings', icon: SettingsIcon },
];

const linkClass = ({ isActive }) =>
  `flex items-center gap-2 rounded-md px-3 py-3 text-sm whitespace-nowrap lg:py-2 ${
    isActive ? 'bg-pine font-medium text-volt' : 'text-slate-700 hover:bg-mint hover:text-forest'
  }`;

/**
 * Below lg (phones, iPad portrait): a top bar with a menu button; the menu opens as a
 * two-column panel. From lg: a fixed-width sidebar, so tables keep their width on tablets.
 */
export function AdminLayout() {
  const { user } = useAuth();
  const menu = useNavMenu();
  const unread = useUnreadCount();
  const storeName = useStoreName();

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900 lg:flex-row">
      <SkipLink />
      <RouteTitle />
      <aside className="sticky top-0 z-30 border-t-4 border-b border-volt border-b-slate-200 bg-white lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0 lg:border-r-slate-200">
        {/* From lg the sidebar is narrow: the name takes the full width, "View store" goes below. */}
        <div className="flex items-center gap-2 px-4 py-2 lg:flex-wrap lg:gap-y-0 lg:py-4">
          <Link to="/admin" className="flex min-h-11 min-w-0 items-center gap-2 lg:basis-full">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 shrink-0 rotate-45 rounded-[2px] bg-volt ring-2 ring-pine"
            />
            <span className="min-w-0">
              {/* Admin-set names can be up to 100 characters: cap at two lines. */}
              <span className="line-clamp-2 font-bold tracking-tight break-words">
                {storeName}
              </span>{' '}
              <span className="block text-xs text-slate-500">Admin</span>
            </span>
          </Link>
          <Link
            to="/"
            className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-sm whitespace-nowrap text-slate-600 hover:text-slate-900 lg:ml-0 lg:min-h-9 lg:pl-[1.125rem]"
          >
            <ViewStoreIcon size={ICON_SM} className="shrink-0" />
            View store
          </Link>
          <MenuToggle
            open={menu.open}
            onClick={menu.toggle}
            controls={MENU_ID}
            badge={(unread.data ?? 0) > 0}
            label="Admin menu"
            className="lg:hidden"
          />
        </div>

        <div
          id={MENU_ID}
          className={`${menu.open ? 'block' : 'hidden'} max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-slate-200 lg:block lg:max-h-none lg:flex-1 lg:border-0`}
        >
          <nav aria-label="Admin">
            <ul className="grid grid-cols-2 gap-1 p-2 sm:grid-cols-3 lg:grid-cols-1 lg:pt-0">
              {links.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} end={link.end} className={linkClass}>
                    <link.icon size={ICON_MD} className="shrink-0" />
                    <span className="min-w-0 truncate">{link.label}</span>
                  </NavLink>
                </li>
              ))}
              <li>
                <NotificationsLink to="/admin/notifications" className={linkClass} icon />
              </li>
            </ul>
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 lg:block">
            <p className="max-w-full truncate text-xs text-slate-500" title={user.email}>
              {user.email}
            </p>
            <div className="flex items-center gap-3 lg:mt-2 lg:justify-between">
              <SignOutButton className="min-h-11 px-2 py-1 text-sm lg:-ml-2 lg:min-h-0" icon />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 lg:px-8">
        <OfflineNotice />
        <Suspense fallback={<PageLoading label="Loading page…" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
