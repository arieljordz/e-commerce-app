import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { SkipLink } from '../components/SkipLink.jsx';
import { StoreMark } from '../components/StoreMark.jsx';
import { RouteTitle } from '../components/RouteTitle.jsx';
import { MenuToggle } from '../components/ui/MenuToggle.jsx';
import { useNavMenu } from '../components/ui/useNavMenu.js';
import { useAuth } from '../features/auth/AuthContext.js';
import { SignOutButton } from '../features/auth/SignOutButton.jsx';
import { SearchForm } from '../features/catalog/SearchForm.jsx';
import { useStoreName } from '../features/catalog/queries.js';
import { CartLink } from '../features/cart/CartLink.jsx';
import { NotificationsLink } from '../features/notifications/NotificationsLink.jsx';
import { useUnreadCount } from '../features/notifications/queries.js';
import { ThemeToggle } from '../features/theme/ThemeToggle.jsx';
import { InstallAppButton } from '../features/pwa/InstallAppButton.jsx';
import { OfflineNotice } from '../features/pwa/OfflineNotice.jsx';
import {
  AccountIcon,
  CartIcon,
  DashboardIcon,
  HomeIcon,
  ICON_MD,
  InviteIcon,
  ShopIcon,
  SignInIcon,
  WishlistIcon,
} from '../components/ui/icons.js';

const MENU_ID = 'site-menu';

// One set of links: a stacked menu below `lg`, an inline row from `lg` up.
function navClass({ isActive }) {
  return `flex items-center gap-3 rounded-md px-3 py-3 text-base underline-offset-8 lg:inline-flex lg:gap-1.5 lg:px-2 lg:py-1 lg:text-sm ${
    isActive
      ? 'bg-mint font-semibold text-forest lg:bg-transparent lg:underline lg:decoration-volt lg:decoration-[3px]'
      : 'text-slate-700 hover:bg-mint hover:text-forest lg:text-slate-600 lg:hover:bg-transparent lg:hover:underline lg:hover:decoration-volt lg:hover:decoration-2'
  }`;
}

// Account pages that have their own header link. On these only that link is highlighted,
// not Account as well; Account stays highlighted on the rest (profile, orders, addresses…).
const OWN_HEADER_LINKS = ['/account/wishlist', '/account/notifications'];

function isUnder(pathname, path) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

function AccountNav() {
  const { status, user } = useAuth();
  const { pathname } = useLocation();
  // Render nothing while the session is being checked to avoid a sign-in/sign-out flicker.
  if (status === 'loading') return null;

  if (status === 'anonymous') {
    return (
      <>
        <li>
          <NavLink to="/login" className={navClass}>
            <SignInIcon size={ICON_MD} className="shrink-0" />
            Sign in
          </NavLink>
        </li>
        <li className="pt-2 lg:pt-0">
          <Link
            to="/register"
            className="flex items-center justify-center gap-2 rounded-md bg-volt px-3 py-3 text-base font-semibold text-pine hover:bg-volt-strong lg:inline-flex lg:py-1.5 lg:text-sm"
          >
            <InviteIcon size={ICON_MD} className="shrink-0 lg:hidden" />
            Create account
          </Link>
        </li>
      </>
    );
  }

  const accountActive =
    isUnder(pathname, '/account') &&
    !(user.role === 'customer' && OWN_HEADER_LINKS.some((path) => isUnder(pathname, path)));

  return (
    <>
      {user.role === 'admin' && (
        <li>
          <NavLink to="/admin" className={navClass}>
            <DashboardIcon size={ICON_MD} className="shrink-0" />
            Admin
          </NavLink>
        </li>
      )}
      {/* From lg these three are icon-only: the text stays for screen readers (and as a tooltip). */}
      {user.role === 'customer' && (
        <>
          <li>
            <NavLink to="/account/wishlist" title="Wishlist" className={navClass}>
              <WishlistIcon size={ICON_MD} className="shrink-0" />
              <span className="lg:sr-only">Wishlist</span>
            </NavLink>
          </li>
          <li>
            <NotificationsLink className={navClass} icon compact />
          </li>
        </>
      )}
      <li>
        <Link
          to="/account"
          title="Account"
          aria-current={accountActive ? 'page' : undefined}
          className={navClass({ isActive: accountActive })}
        >
          <AccountIcon size={ICON_MD} className="shrink-0" />
          <span className="lg:sr-only">Account</span>
        </Link>
      </li>
      <li>
        <SignOutButton
          icon
          iconSize={ICON_MD}
          className="w-full gap-3 px-3 py-3 text-left text-base lg:w-auto lg:gap-1.5 lg:px-2 lg:py-1 lg:text-sm"
        />
      </li>
    </>
  );
}

export function StorefrontLayout() {
  const menu = useNavMenu();
  const unread = useUnreadCount();
  const storeName = useStoreName();
  const { user } = useAuth();
  const hasUnread = user?.role === 'customer' && (unread.data ?? 0) > 0;

  return (
    <div className="flex min-h-dvh flex-col border-t-4 border-volt bg-white text-slate-900">
      <SkipLink />
      <RouteTitle />
      <OfflineNotice />
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:py-3">
          <Link
            to="/"
            className="group flex min-h-11 min-w-0 flex-1 items-center md:max-w-64 md:flex-none gap-2 text-lg font-bold tracking-tight"
          >
            <StoreMark
              size={32}
              className="transition-transform group-hover:-rotate-6 motion-reduce:transition-none"
            />
            {/* Admin-set names can be up to 100 characters: cap at two lines. */}
            <span className="line-clamp-2 break-words">{storeName}</span>
          </Link>

          {/* Full width on its own row on phones; inline from md. */}
          <SearchForm className="order-[70] w-full md:order-none md:ml-2 md:w-auto md:max-w-sm md:flex-1" />

          <nav
            id={MENU_ID}
            aria-label="Main"
            className={`${menu.open ? 'block' : 'hidden'} order-[60] w-full border-t border-slate-200 pt-2 pb-3 lg:order-none lg:ml-auto lg:block lg:w-auto lg:border-0 lg:p-0`}
          >
            <ul className="flex flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2">
              <li>
                <NavLink to="/" end className={navClass}>
                  <HomeIcon size={ICON_MD} className="shrink-0" />
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/products" className={navClass}>
                  <ShopIcon size={ICON_MD} className="shrink-0" />
                  Shop
                </NavLink>
              </li>
              <AccountNav />
              <li className="flex items-center justify-between gap-3 px-3 pt-3 lg:p-0">
                <span className="text-sm text-slate-600 lg:sr-only">Theme</span>
                <ThemeToggle />
              </li>
            </ul>
          </nav>

          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            <CartLink
              className={({ isActive }) =>
                `inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm hover:bg-mint hover:text-forest ${
                  isActive ? 'font-semibold text-forest' : 'text-slate-700'
                }`
              }
              icon={<CartIcon size={ICON_MD + 2} className="shrink-0" />}
            />
            <MenuToggle
              open={menu.open}
              onClick={menu.toggle}
              controls={MENU_ID}
              badge={hasUnread}
              className="lg:hidden"
              label={hasUnread ? 'Menu, unread notifications' : 'Menu'}
            />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8"
      >
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <p>
              © {new Date().getFullYear()} {storeName}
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
                  <Link to={to} className="inline-block py-1.5 hover:text-slate-900">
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
