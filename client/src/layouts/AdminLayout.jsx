import { Suspense } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { SkipLink } from '../components/SkipLink.jsx';
import { RouteTitle } from '../components/RouteTitle.jsx';
import { PageLoading } from '../components/ui/PageLoading.jsx';
import { useAuth } from '../features/auth/AuthContext.js';
import { SignOutButton } from '../features/auth/SignOutButton.jsx';
import { NotificationsLink } from '../features/notifications/NotificationsLink.jsx';
import { ThemeToggle } from '../features/theme/ThemeToggle.jsx';
import { OfflineNotice } from '../features/pwa/OfflineNotice.jsx';

const links = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/orders', label: 'Orders' },
  { to: '/admin/products', label: 'Products' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/inventory', label: 'Inventory' },
  { to: '/admin/vouchers', label: 'Vouchers' },
  { to: '/admin/reviews', label: 'Reviews' },
  { to: '/admin/customers', label: 'Customers' },
  { to: '/admin/team', label: 'Team & audit log' },
  { to: '/admin/settings', label: 'Settings' },
];

const linkClass = ({ isActive }) =>
  `block rounded px-3 py-2 text-sm whitespace-nowrap ${isActive ? 'bg-pine font-medium text-volt' : 'text-slate-700 hover:bg-mint hover:text-forest'}`;

export function AdminLayout() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 md:flex-row">
      <SkipLink />
      <RouteTitle />
      <aside className="border-t-4 border-b border-volt border-b-slate-200 bg-white md:w-60 md:shrink-0 md:border-r md:border-b-0 md:border-r-slate-200">
        <div className="flex items-center justify-between px-4 py-4">
          <Link to="/admin" className="flex items-center gap-2 font-bold tracking-tight">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rotate-45 rounded-[2px] bg-volt ring-2 ring-pine"
            />
            Store admin
          </Link>
          <Link to="/" className="text-sm text-slate-600 hover:text-slate-900">
            View store
          </Link>
        </div>
        <nav aria-label="Admin">
          <ul className="flex gap-1 overflow-x-auto px-2 pb-3 md:flex-col md:overflow-visible">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink to={link.to} end={link.end} className={linkClass}>
                  {link.label}
                </NavLink>
              </li>
            ))}
            <li>
              <NotificationsLink to="/admin/notifications" className={linkClass} />
            </li>
          </ul>
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 md:block">
          <p className="truncate text-xs text-slate-500" title={user.email}>
            {user.email}
          </p>
          <div className="flex items-center gap-3 md:mt-2 md:justify-between">
            <SignOutButton className="md:-ml-2" />
            <ThemeToggle />
          </div>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <OfflineNotice />
        <Suspense fallback={<PageLoading label="Loading page…" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
