import { Outlet } from 'react-router';
import { AddressIcon, ICON_MD, OrdersIcon, WishlistIcon } from '../components/ui/icons.js';

const BENEFITS = [
  [OrdersIcon, 'Follow every order from packing to delivery'],
  [AddressIcon, 'Save your addresses for faster checkout'],
  [WishlistIcon, 'Keep a wishlist of what you like'],
];

/** Sign-in style forms in a card; from lg, beside a panel on what an account is for. */
export function AuthLayout() {
  return (
    <div className="mx-auto grid w-full max-w-md overflow-hidden rounded-2xl sm:mt-4 sm:border sm:border-slate-200 lg:max-w-5xl lg:grid-cols-2">
      <div className="relative isolate hidden flex-col justify-center gap-8 overflow-hidden bg-pine p-12 text-on-dark lg:flex">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-24 -z-10 h-96 w-96 rounded-full bg-volt/25 blur-3xl"
        />
        <p className="text-3xl font-extrabold tracking-tight text-balance">
          Everything you order, in one place.
        </p>
        <ul className="space-y-5 text-emerald-100">
          {BENEFITS.map(([Icon, text]) => (
            <li key={text} className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pine-soft text-volt">
                <Icon size={ICON_MD} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 py-2 sm:p-10 lg:px-12 lg:py-14">
        <Outlet />
      </div>
    </div>
  );
}
