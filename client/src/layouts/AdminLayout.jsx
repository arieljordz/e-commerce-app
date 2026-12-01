import { Link, NavLink, Outlet } from 'react-router';
import { SkipLink } from '../components/SkipLink.jsx';
import { useAuth } from '../features/auth/AuthContext.js';
import { SignOutButton } from '../features/auth/SignOutButton.jsx';

const links = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/products', label: 'Products' },
  { to: '/admin/categories', label: 'Categories' },
  { to: '/admin/inventory', label: 'Inventory' },
  { to: '/admin/settings', label: 'Settings' },
];

export function AdminLayout() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 md:flex-row">
      <SkipLink />
      <aside className="border-b border-slate-200 bg-white md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-4 py-4">
          <Link to="/admin" className="font-bold tracking-tight">
            Store admin
          </Link>
          <Link to="/" className="text-sm text-slate-600 hover:text-slate-900">
            View store
          </Link>
        </div>
        <nav aria-label="Admin">
          <ul className="flex gap-1 px-2 pb-3 md:flex-col">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.end}
                  className={({ isActive }) =>
                    `block rounded px-3 py-2 text-sm ${isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`
                  }
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 md:block">
          <p className="truncate text-xs text-slate-500" title={user.email}>
            {user.email}
          </p>
          <SignOutButton className="md:-ml-2" />
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <Outlet />
      </main>
    </div>
  );
}
