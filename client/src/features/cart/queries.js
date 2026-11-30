import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext.js';
import {
  addCartItem,
  addToWishlist,
  clearCart,
  getCart,
  getWishlist,
  removeCartItem,
  removeFromWishlist,
  updateCartItem,
} from '../../services/cartApi.js';

/** Carts and wishlists belong to customer accounts (the API refuses admins). */
export function useIsCustomer() {
  const { status, user } = useAuth();
  return status === 'authenticated' && user.role === 'customer';
}

// Keys include the user id so one account never sees another's cached cart.
export const cartKeys = {
  cart: (userId) => ['cart', userId],
  wishlist: (userId) => ['wishlist', userId],
};

export function useCart() {
  const { user } = useAuth();
  const isCustomer = useIsCustomer();
  return useQuery({
    queryKey: cartKeys.cart(user?.id),
    queryFn: getCart,
    enabled: isCustomer,
    // Prices and stock can change at any time; always re-read when shown.
    staleTime: 0,
  });
}

/** Mutations return the refreshed cart, which replaces the cached one. */
export function useCartMutation(mutationFn) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (cart) => queryClient.setQueryData(cartKeys.cart(user?.id), cart),
  });
}

export function useAddToCart() {
  return useCartMutation(addCartItem);
}

export function useUpdateCartItem() {
  return useCartMutation(({ variantId, quantity }) => updateCartItem(variantId, quantity));
}

export function useRemoveCartItem() {
  return useCartMutation((variantId) => removeCartItem(variantId));
}

export function useClearCart() {
  return useCartMutation(clearCart);
}

export function useWishlist() {
  const { user } = useAuth();
  const isCustomer = useIsCustomer();
  return useQuery({
    queryKey: cartKeys.wishlist(user?.id),
    queryFn: getWishlist,
    enabled: isCustomer,
  });
}

/** Adds or removes a product, then refreshes the wishlist. */
export function useToggleWishlist() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, saved }) =>
      saved ? removeFromWishlist(productId) : addToWishlist(productId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cartKeys.wishlist(user?.id) }),
  });
}
