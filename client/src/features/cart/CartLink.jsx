import { NavLink } from 'react-router';
import { useCart, useIsCustomer } from './queries.js';

/** Header link to the cart with the number of items, for customers. */
export function CartLink({ className }) {
  const isCustomer = useIsCustomer();
  const cart = useCart();
  if (!isCustomer) return null;
  const count = cart.data?.itemCount ?? 0;
  return (
    <NavLink to="/cart" className={className}>
      Cart
      {count > 0 && (
        <span className="ml-1 rounded-full bg-volt px-1.5 py-0.5 text-xs font-semibold text-pine">
          {count}
          <span className="sr-only"> {count === 1 ? 'item' : 'items'}</span>
        </span>
      )}
    </NavLink>
  );
}
