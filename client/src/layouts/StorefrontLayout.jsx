import { Link, NavLink, Outlet } from 'react-router';
import { SkipLink } from '../components/SkipLink.jsx';

const APP_NAME = import.meta.env.VITE_APP_NAME || 'My Online Store';

function navClass({ isActive }) {
  return `rounded px-2 py-1 text-sm ${isActive ? 'font-semibold text-slate-900' : 'text-slate-600 hover:text-slate-900'}`;
}

export function StorefrontLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <SkipLink />
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <Link to="/" className="text-lg font-bold tracking-tight">
            {APP_NAME}
          </Link>
          <nav aria-label="Main">
            <ul className="flex items-center gap-2">
              <li>
                <NavLink to="/" end className={navClass}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/account" className={navClass}>
                  Account
                </NavLink>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200">
        <p className="mx-auto max-w-6xl px-4 py-6 text-sm text-slate-500">
          © {new Date().getFullYear()} {APP_NAME}
        </p>
      </footer>
    </div>
  );
}
