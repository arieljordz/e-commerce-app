import { Link, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { useIsCustomer, useToggleWishlist, useWishlist } from './queries.js';
import { showToast } from '../../components/ui/toastState.js';
import { ICON_MD, WishlistIcon } from '../../components/ui/icons.js';

// Above the card's full-size link; 44px so it is easy to hit without opening the product.
const className =
  'absolute top-2 right-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-slate-700 transition-colors enabled-hover:border-fern enabled-hover:text-forest disabled:opacity-60';

/** Save/unsave heart on a product card. Guests are sent to sign in; admins don't see it. */
export function WishlistHeart({ product }) {
  const { status } = useAuth();
  const isCustomer = useIsCustomer();
  const wishlist = useWishlist();
  const toggle = useToggleWishlist();
  const location = useLocation();
  const label = `Save ${product.name} to wishlist`;

  if (status === 'anonymous') {
    const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
    return (
      <Link to={`/login?redirect=${redirect}`} aria-label={label} className={className}>
        <WishlistIcon size={ICON_MD} />
      </Link>
    );
  }
  if (!isCustomer) return null;

  const saved = Boolean(wishlist.data?.some((p) => p.id === product.id));
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={saved}
      disabled={wishlist.isPending || toggle.isPending}
      onClick={() =>
        toggle.mutate(
          { productId: product.id, saved },
          {
            onSuccess: () =>
              showToast(
                saved
                  ? { message: 'Removed from your wishlist.' }
                  : {
                      message: 'Saved to your wishlist.',
                      action: { to: '/account/wishlist', label: 'View' },
                    },
              ),
            onError: (error) => showToast({ tone: 'error', message: error.message }),
          },
        )
      }
      className={className}
    >
      <WishlistIcon size={ICON_MD} className={saved ? 'fill-current text-red-600' : ''} />
    </button>
  );
}
