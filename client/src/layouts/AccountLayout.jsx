import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  AddressIcon,
  ICON_SM,
  NotificationsIcon,
  OrdersIcon,
  PasswordIcon,
  ProfileIcon,
  WishlistIcon,
} from '../components/ui/icons.js';

const links = [
  { to: '/account', label: 'Profile', icon: ProfileIcon, end: true },
  { to: '/account/orders', label: 'Orders', icon: OrdersIcon },
  { to: '/account/addresses', label: 'Addresses', icon: AddressIcon },
  { to: '/account/security', label: 'Password', icon: PasswordIcon },
  { to: '/account/wishlist', label: 'Wishlist', icon: WishlistIcon },
  { to: '/account/notifications', label: 'Notifications', icon: NotificationsIcon },
];

export function AccountLayout() {
  const listRef = useRef(null);
  const { pathname } = useLocation();
  // On phones the strip scrolls sideways: keep the current tab visible.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector('[aria-current="page"]');
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    <div className="flex flex-col gap-6 md:flex-row lg:gap-10">
      {/* Phones: a tab strip that scrolls sideways inside itself (edge to edge).
          From md: a sidebar. */}
      <nav
        aria-label="Account"
        className="-mx-4 sm:-mx-6 md:sticky md:top-24 md:mx-0 md:w-52 md:shrink-0 md:self-start lg:w-60"
      >
        <ul
          ref={listRef}
          className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4 [scrollbar-width:none] sm:px-6 md:flex-col md:overflow-visible md:rounded-xl md:border md:p-2"
        >
          {links.map((link) => (
            <li key={link.to} className="shrink-0">
              <NavLink
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  `flex items-center gap-2 border-b-2 px-3 py-3 text-sm whitespace-nowrap transition-colors md:rounded-lg md:border-b-0 md:py-2.5 ${
                    isActive
                      ? 'border-volt font-semibold text-forest md:bg-pine md:text-volt'
                      : 'border-transparent text-slate-600 hover:text-forest md:hover:bg-mint'
                  }`
                }
              >
                <link.icon size={ICON_SM} className="shrink-0" />
                {link.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <section className="min-w-0 flex-1">
        <Outlet />
      </section>
    </div>
  );
}
