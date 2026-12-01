import { apiRequest } from './apiClient.js';
import { toQueryString } from './catalogApi.js';

// Address book, checkout and orders of the signed-in customer. The API computes
// every price, fee and total; the client only sends choices.

export async function listAddresses() {
  return (await apiRequest('/me/addresses')).data;
}

export async function createAddress(body) {
  return (await apiRequest('/me/addresses', { method: 'POST', body })).data;
}

export async function updateAddress(id, body) {
  return (await apiRequest(`/me/addresses/${id}`, { method: 'PATCH', body })).data;
}

export async function setDefaultAddress(id) {
  return (await apiRequest(`/me/addresses/${id}/default`, { method: 'POST' })).data;
}

export async function deleteAddress(id) {
  await apiRequest(`/me/addresses/${id}`, { method: 'DELETE' });
}

/** { addressId?, paymentMethod?, paymentChannel? } → quote with problems[]; never writes. */
export async function previewCheckout(body) {
  return (await apiRequest('/checkout/preview', { method: 'POST', body })).data;
}

/**
 * Places the order. The same idempotencyKey must be reused for retries of the
 * same checkout, so a double click or a lost response never creates two orders.
 */
export async function placeOrder(body, idempotencyKey) {
  const { data } = await apiRequest('/orders', {
    method: 'POST',
    body,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  // { order, payment }: payment is null for COD, or the gateway checkout for online orders.
  return data;
}

/** Opens (or reuses) a gateway checkout for an order awaiting online payment. */
export async function startPayment(orderNumber) {
  return (
    await apiRequest(`/orders/${encodeURIComponent(orderNumber)}/payment-attempts`, {
      method: 'POST',
    })
  ).data.payment;
}

// Development sandbox gateway (PAYMENT_PROVIDER=sandbox only).
export async function getSandboxCheckout(sessionId) {
  return (await apiRequest(`/payments/sandbox/${encodeURIComponent(sessionId)}`)).data;
}

export async function completeSandboxCheckout(sessionId, outcome) {
  return (
    await apiRequest(`/payments/sandbox/${encodeURIComponent(sessionId)}/complete`, {
      method: 'POST',
      body: { outcome },
    })
  ).data;
}

/** Leaves the SPA for the gateway's hosted payment page. */
export function goToCheckout(url) {
  window.location.assign(url);
}

export function listOrders(params) {
  return apiRequest(`/orders${toQueryString(params)}`);
}

export async function getOrder(orderNumber) {
  return (await apiRequest(`/orders/${encodeURIComponent(orderNumber)}`)).data;
}

export async function cancelOrder(orderNumber, reason) {
  return (
    await apiRequest(`/orders/${encodeURIComponent(orderNumber)}/cancel`, {
      method: 'POST',
      body: reason ? { reason } : {},
    })
  ).data;
}

export async function getStoreSettings() {
  return (await apiRequest('/admin/store-settings')).data;
}

export async function updateStoreSettings(body) {
  return (await apiRequest('/admin/store-settings', { method: 'PATCH', body })).data;
}
