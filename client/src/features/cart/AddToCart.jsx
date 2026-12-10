import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { useAddToCart, useIsCustomer, useToggleWishlist, useWishlist } from './queries.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { AddIcon, CartIcon, ICON_SM, MinusIcon, WishlistIcon } from '../../components/ui/icons.js';

const MAX_QUANTITY = 99;

function SignInPrompt({ children }) {
  const location = useLocation();
  const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
  return (
    <Link
      to={`/login?redirect=${redirect}`}
      className="block w-full rounded-md bg-volt px-4 py-3 text-center text-sm font-semibold text-pine hover:bg-volt-strong"
    >
      {children}
    </Link>
  );
}

export function QuantityInput({
  value,
  onChange,
  max = MAX_QUANTITY,
  label = 'Quantity',
  disabled,
}) {
  const id = useId();
  const clamp = (n) => Math.min(Math.max(1, n), max);
  const button =
    'inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-300 hover:bg-slate-50 disabled:opacity-40 sm:h-9 sm:w-9';
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <button
        type="button"
        className={button}
        aria-label="Decrease quantity"
        disabled={disabled || value <= 1}
        onClick={() => onChange(clamp(value - 1))}
      >
        <MinusIcon size={ICON_SM} />
      </button>
      <input
        id={id}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ''), 10);
          onChange(Number.isNaN(n) ? 1 : clamp(n));
        }}
        className="h-11 w-16 rounded-md border border-slate-300 text-center text-sm sm:h-9 sm:w-14"
      />
      <button
        type="button"
        className={button}
        aria-label="Increase quantity"
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        <AddIcon size={ICON_SM} />
      </button>
    </div>
  );
}

/** Quantity and add-to-cart for the selected variant. */
export function AddToCart({ variant }) {
  const { status, user } = useAuth();
  const isCustomer = useIsCustomer();
  const [quantity, setQuantity] = useState(1);
  const add = useAddToCart();
  const canBuy = Boolean(variant?.available);

  if (status === 'loading') return null;
  if (status === 'anonymous') return <SignInPrompt>Sign in to add to cart</SignInPrompt>;
  if (!isCustomer) {
    return (
      <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
        You are signed in as {user.role === 'admin' ? 'an admin' : user.role}. Use a customer
        account to shop.
      </p>
    );
  }

  const limitWarning = add.data?.warnings.find((w) => w.code === 'QUANTITY_LIMITED');
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (canBuy) add.mutate({ variantId: variant.id, quantity });
      }}
    >
      <QuantityInput value={quantity} onChange={setQuantity} disabled={!canBuy} />
      <button
        type="submit"
        disabled={!canBuy || add.isPending}
        aria-busy={add.isPending || undefined}
        className="flex w-full items-center justify-center gap-2 rounded-md bg-volt px-4 py-3 text-sm font-semibold text-pine hover:bg-volt-strong disabled:cursor-not-allowed disabled:opacity-50"
      >
        {canBuy && <CartIcon size={ICON_SM} className="shrink-0" />}
        {add.isPending
          ? 'Adding…'
          : canBuy
            ? 'Add to cart'
            : variant
              ? 'Sold out'
              : 'Choose options'}
      </button>
      <FormAlert>{add.error?.message}</FormAlert>
      {add.isSuccess && (
        <FormAlert tone="success">
          {limitWarning ? limitWarning.message : 'Added to your cart.'}{' '}
          <Link to="/cart" className="font-medium underline">
            View cart
          </Link>
        </FormAlert>
      )}
    </form>
  );
}

/** Save/unsave toggle. Guests are sent to sign in. */
export function WishlistButton({ productId }) {
  const { status } = useAuth();
  const isCustomer = useIsCustomer();
  const wishlist = useWishlist();
  const toggle = useToggleWishlist();
  const location = useLocation();

  const className =
    'inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm hover:bg-slate-50 disabled:opacity-50 sm:min-h-9';
  if (status === 'anonymous') {
    const redirect = encodeURIComponent(location.pathname);
    return (
      <Link to={`/login?redirect=${redirect}`} className={className}>
        <WishlistIcon size={ICON_SM} className="shrink-0" /> Save to wishlist
      </Link>
    );
  }
  if (!isCustomer) return null;

  const saved = Boolean(wishlist.data?.some((p) => p.id === productId));
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-pressed={saved}
        disabled={wishlist.isPending || toggle.isPending}
        onClick={() => toggle.mutate({ productId, saved })}
        className={className}
      >
        {/* Filled when saved; aria-pressed says the same to screen readers. */}
        <WishlistIcon
          size={ICON_SM}
          className={`shrink-0 ${saved ? 'fill-current text-red-600' : ''}`}
        />
        {saved ? 'Saved to wishlist' : 'Save to wishlist'}
      </button>
      <FormAlert>{toggle.error?.message}</FormAlert>
    </div>
  );
}
