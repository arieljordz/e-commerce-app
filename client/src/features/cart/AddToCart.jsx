import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { useAddToCart, useIsCustomer, useToggleWishlist, useWishlist } from './queries.js';
import { Button } from '../../components/ui/Button.jsx';
import { buttonClass } from '../../components/ui/buttonClass.js';
import { showToast } from '../../components/ui/toastState.js';
import { PHONE, useMediaQuery } from '../../components/ui/useMediaQuery.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { AddIcon, CartIcon, ICON_SM, MinusIcon, WishlistIcon } from '../../components/ui/icons.js';

const MAX_QUANTITY = 99;

/** The phone bar at the bottom of a product page: price on the left, the one action on the right. */
function BuyBar({ price, children }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-slate-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div className="min-w-0 flex-1">{price}</div>
      <div className="w-1/2 shrink-0">{children}</div>
    </div>
  );
}

function SignInPrompt({ children }) {
  const location = useLocation();
  const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
  return (
    <Link
      to={`/login?redirect=${redirect}`}
      className={buttonClass({ size: 'lg', className: 'w-full text-center' })}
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
    'inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 enabled-hover:border-fern enabled-hover:bg-mint disabled:opacity-40 sm:h-10 sm:w-10';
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
        className="h-11 w-16 rounded-lg border border-slate-300 bg-white text-center text-sm sm:h-10 sm:w-14"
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

/**
 * Quantity and add-to-cart for the selected variant. On phones the button moves into a bar
 * fixed to the bottom of the screen, next to `price`; it still submits this form.
 */
export function AddToCart({ variant, price }) {
  const { status, user } = useAuth();
  const isCustomer = useIsCustomer();
  const phone = useMediaQuery(PHONE);
  const formId = useId();
  const [quantity, setQuantity] = useState(1);
  const add = useAddToCart();
  const canBuy = Boolean(variant?.available);

  if (status === 'loading') return null;
  if (status === 'anonymous') {
    return phone ? (
      <BuyBar price={price}>
        <SignInPrompt>Sign in to buy</SignInPrompt>
      </BuyBar>
    ) : (
      <SignInPrompt>Sign in to add to cart</SignInPrompt>
    );
  }
  if (!isCustomer) {
    return (
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        You are signed in as {user.role === 'admin' ? 'an admin' : user.role}. Use a customer
        account to shop.
      </p>
    );
  }

  let label = 'Add to cart';
  if (add.isPending) label = 'Adding…';
  else if (!canBuy) label = variant ? 'Sold out' : 'Choose options';
  const submit = (
    <Button
      type="submit"
      form={formId}
      size="lg"
      icon={canBuy ? CartIcon : undefined}
      disabled={!canBuy || add.isPending}
      aria-busy={add.isPending || undefined}
      className="w-full"
    >
      {label}
    </Button>
  );

  return (
    <form
      id={formId}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canBuy || add.isPending) return;
        add.mutate(
          { variantId: variant.id, quantity },
          {
            onSuccess: (cart) =>
              showToast({
                message:
                  cart.warnings.find((w) => w.code === 'QUANTITY_LIMITED')?.message ??
                  'Added to your cart.',
                action: { to: '/cart', label: 'View cart' },
              }),
          },
        );
      }}
    >
      <QuantityInput value={quantity} onChange={setQuantity} disabled={!canBuy} />
      {phone ? <BuyBar price={price}>{submit}</BuyBar> : submit}
      <FormAlert>{add.error?.message}</FormAlert>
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

  const className = buttonClass({ variant: 'secondary', className: 'w-full' });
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
