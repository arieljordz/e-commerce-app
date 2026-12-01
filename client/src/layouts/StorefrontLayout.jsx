import { Link, NavLink, Outlet } from 'react-router';
import { SkipLink } from '../components/SkipLink.jsx';
import { RouteTitle } from '../components/RouteTitle.jsx';
import { useAuth } from '../features/auth/AuthContext.js';
import { SignOutButton } from '../features/auth/SignOutButton.jsx';
import { SearchForm } from '../features/catalog/SearchForm.jsx';
import { CartLink } from '../features/cart/CartLink.jsx';
import { NotificationsLink } from '../features/notifications/NotificationsLink.jsx';
import { ThemeToggle } from '../features/theme/ThemeToggle.jsx';
import { InstallAppButton } from '../features/pwa/InstallAppButton.jsx';
import { OfflineNotice } from '../features/pwa/OfflineNotice.jsx';

const APP_NAME = import.meta.env.VITE_APP_NAME || 'My Online Store';

function navClass({ isActive }) {
  return `rounded px-2 py-1 text-sm underline-offset-8 ${isActive ? 'font-semibold text-forest underline decoration-volt decoration-[3px]' : 'text-slate-600 hover:text-forest hover:underline hover:decoration-volt hover:decoration-2'}`;
}

function AccountNav() {
  const { status, user } = useAuth();
  // Render nothing while the session is being checked to avoid a sign-in/sign-out flicker.
  if (status === 'loading') return null;

  if (status === 'anonymous') {
    return (
      <>
        <li>
          <NavLink to="/login" className={navClass}>
            Sign in
          </NavLink>
        </li>
        <li>
          <Link
            to="/register"
            className="rounded-md bg-volt px-3 py-1.5 text-sm font-semibold text-pine hover:bg-volt-strong"
          >
            Create account
          </Link>
        </li>
      </>
    );
  }

  return (
    <>
      {user.role === 'admin' && (
        <li>
          <NavLink to="/admin" className={navClass}>
            Admin
          </NavLink>
        </li>
      )}
      {user.role === 'customer' && (
        <>
          <li>
            <CartLink className={navClass} />
          </li>
          <li>
            <NotificationsLink className={navClass} />
          </li>
        </>
      )}
      <li>
        <NavLink to="/account" className={navClass}>
          Account
        </NavLink>
      </li>
      <li>
        <SignOutButton />
      </li>
    </>
  );
}

export function StorefrontLayout() {
  return (
    <div className="flex min-h-screen flex-col border-t-4 border-volt bg-white text-slate-900">
      <SkipLink />
      <RouteTitle />
      <OfflineNotice />
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4">
          <Link to="/" className="group flex items-center gap-2 text-lg font-bold tracking-tight">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rotate-45 rounded-[3px] bg-volt ring-2 ring-pine transition-transform group-hover:rotate-[135deg] motion-reduce:transition-none"
            />
            {APP_NAME}
          </Link>
          <SearchForm />
          <nav aria-label="Main">
            <ul className="flex flex-wrap items-center gap-2">
              <li>
                <NavLink to="/" end className={navClass}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/products" className={navClass}>
                  Shop
                </NavLink>
              </li>
              <AccountNav />
              <li>
                <ThemeToggle />
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-6 text-sm text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <p>
              © {new Date().getFullYear()} {APP_NAME}
            </p>
            <InstallAppButton />
          </div>
          <nav aria-label="Store policies">
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {[
                ['/shipping', 'Shipping'],
                ['/returns', 'Returns and refunds'],
                ['/terms', 'Terms of Sale'],
                ['/privacy', 'Privacy Policy'],
              ].map(([to, label]) => (
                <li key={to}>
                  <Link to={to} className="hover:text-slate-900">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
