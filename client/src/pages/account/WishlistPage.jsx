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
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Wishlist</h1>
      {!isCustomer ? (
        <p className="text-slate-600">Wishlists are available to customer accounts.</p>
      ) : (
        <QueryState query={wishlist} loadingLabel="Loading your wishlist…">
          {(products) =>
            products.length ? (
              <>
                <FormAlert>{toggle.error?.message}</FormAlert>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 lg:grid-cols-3 xl:grid-cols-4">
                  {products.map((product) => (
                    <li key={product.id} className="flex min-w-0 flex-col gap-2">
                      <div className="flex-1">
                        <ProductCard product={product} wishlist={false} />
                      </div>
                      <Button
                        icon={DeleteIcon}
                        variant="link"
                        className="min-h-11 sm:min-h-8"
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
