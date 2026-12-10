import { NavLink } from 'react-router';
import { useCart, useIsCustomer } from './queries.js';

/** Header link to the cart with the number of items, for customers. With an icon, the word "Cart" is for screen readers (and the tooltip) only. */
export function CartLink({ className, icon = null }) {
  const isCustomer = useIsCustomer();
  const cart = useCart();
  if (!isCustomer) return null;
  const count = cart.data?.itemCount ?? 0;
  return (
    <NavLink to="/cart" title={icon ? 'Cart' : undefined} className={className}>
      {icon}
      <span className={icon ? 'sr-only' : undefined}>Cart</span>
      {count > 0 && (
        <span className="rounded-full bg-volt px-1.5 py-0.5 text-xs font-semibold text-pine">
          {count}
          <span className="sr-only"> {count === 1 ? 'item' : 'items'}</span>
        </span>
      )}
    </NavLink>
  );
}
