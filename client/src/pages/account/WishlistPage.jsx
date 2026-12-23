import { Link } from 'react-router';
import { useIsCustomer, useToggleWishlist, useWishlist } from '../../features/cart/queries.js';
import { ProductCard } from '../../components/catalog/ProductCard.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { DeleteIcon, WishlistIcon } from '../../components/ui/icons.js';

export function WishlistPage() {
  const isCustomer = useIsCustomer();
  const wishlist = useWishlist();
  const toggle = useToggleWishlist();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Wishlist</h1>
      {!isCustomer ? (
        <p className="text-slate-600">Wishlists are available to customer accounts.</p>
      ) : (
        <QueryState query={wishlist} loadingLabel="Loading your wishlist…">
          {(products) =>
            products.length ? (
              <>
                <FormAlert>{toggle.error?.message}</FormAlert>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
                  {products.map((product) => (
                    <li key={product.id} className="space-y-2">
                      <ProductCard product={product} wishlist={false} />
                      {/* Above the card's full-size link overlay. */}
                      <Button
                        icon={DeleteIcon}
                        variant="link"
                        className="relative z-10 text-xs"
                        disabled={toggle.isPending}
                        onClick={() => toggle.mutate({ productId: product.id, saved: true })}
                      >
                        Remove<span className="sr-only"> {product.name}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState icon={WishlistIcon} title="No saved products">
                <Link to="/products" className="underline">
                  Browse products
                </Link>{' '}
                and tap “Save to wishlist”.
              </EmptyState>
            )
          }
        </QueryState>
      )}
    </div>
  );
}
