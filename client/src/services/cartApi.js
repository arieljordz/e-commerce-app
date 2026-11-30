import { apiRequest } from './apiClient.js';

// Cart and wishlist of the signed-in customer. The API prices every line;
// the client never sends prices.

export async function getCart() {
  return (await apiRequest('/cart')).data;
}

export async function addCartItem({ variantId, quantity }) {
  return (await apiRequest('/cart/items', { method: 'POST', body: { variantId, quantity } })).data;
}

export async function updateCartItem(variantId, quantity) {
  return (await apiRequest(`/cart/items/${variantId}`, { method: 'PATCH', body: { quantity } }))
    .data;
}

export async function removeCartItem(variantId) {
  return (await apiRequest(`/cart/items/${variantId}`, { method: 'DELETE' })).data;
}

export async function clearCart() {
  return (await apiRequest('/cart', { method: 'DELETE' })).data;
}

export async function getWishlist() {
  return (await apiRequest('/wishlist')).data;
}

export async function addToWishlist(productId) {
  await apiRequest(`/wishlist/${productId}`, { method: 'PUT' });
}

export async function removeFromWishlist(productId) {
  await apiRequest(`/wishlist/${productId}`, { method: 'DELETE' });
}
