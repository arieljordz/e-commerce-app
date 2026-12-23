import { Link, useLocation } from 'react-router';
import { useAuth } from '../features/auth/AuthContext.js';
import { useCart } from '../features/cart/queries.js';
import {
  AccountIcon,
  CartIcon,
  DashboardIcon,
  HomeIcon,
  ICON_MD,
  ShopIcon,
  SignInIcon,
  WishlistIcon,
} from '../components/ui/icons.js';

const under = (path) => (pathname) => pathname === path || pathname.startsWith(`${path}/`);
const isWishlist = under('/account/wishlist');
const isAccount = under('/account');

const HOME = { to: '/', label: 'Home', icon: HomeIcon, active: (p) => p === '/' };
const SHOP = { to: '/products', label: 'Shop', icon: ShopIcon, active: under('/products') };
const CART = { to: '/cart', label: 'Cart', icon: CartIcon, active: under('/cart') };
const WISHLIST = {
  to: '/account/wishlist',
  label: 'Wishlist',
  icon: WishlistIcon,
  active: isWishlist,
};
const ACCOUNT = {
  to: '/account',
  label: 'Account',
  icon: AccountIcon,
  active: (p) => isAccount(p) && !isWishlist(p),
};
const SIGN_IN = { to: '/login', label: 'Sign in', icon: SignInIcon, active: under('/login') };
const ADMIN = { to: '/admin', label: 'Admin', icon: DashboardIcon, active: () => false };

function itemsFor(status, user) {
  // Carts and wishlists belong to customers; guests are asked to sign in when they tap them.
  if (status === 'authenticated' && user.role !== 'customer') return [HOME, SHOP, ADMIN, ACCOUNT];
  return [HOME, SHOP, CART, WISHLIST, status === 'authenticated' ? ACCOUNT : SIGN_IN];
}

/** Phone navigation within thumb reach. The layout decides where it is shown. */
export function BottomBar() {
  const { status, user } = useAuth();
  const { pathname } = useLocation();
  const cart = useCart();
  const count = cart.data?.itemCount ?? 0;

  return (
    <nav
      aria-label="Quick links"
      className="sticky bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex">
        {/* While the session is checked, keep the bar's height but not a wrong last item. */}
        {itemsFor(status, user).map((item) => {
          const active = item.active(pathname);
          return (
            <li
              key={item.to}
              className={`min-w-0 flex-1 ${status === 'loading' && item === SIGN_IN ? 'invisible' : ''}`}
            >
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${
                  active ? 'font-semibold text-forest' : 'text-slate-600'
                }`}
              >
                <span
                  className={`relative flex h-7 w-12 items-center justify-center rounded-full ${
                    active ? 'bg-volt text-pine' : ''
                  }`}
                >
                  <item.icon size={ICON_MD} />
                  {item === CART && count > 0 && (
                    <span className="absolute -top-1 right-0 min-w-5 rounded-full bg-pine px-1 text-center text-xs leading-5 font-semibold text-volt">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </span>
                {item.label}
                {item === CART && count > 0 && (
                  <span className="sr-only">
                    , {count} {count === 1 ? 'item' : 'items'}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
