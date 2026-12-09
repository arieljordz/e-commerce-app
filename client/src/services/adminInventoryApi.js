import { apiRequest } from './apiClient.js';
import { toQueryString } from './catalogApi.js';

/**
 * { variantId, type: 'restock' | 'adjustment', quantityDelta, reason }. Reuse the same
 * idempotencyKey for retries of one adjustment so it is applied once.
 */
export async function adjustStock(body, idempotencyKey) {
  return (
    await apiRequest('/admin/inventory/adjustments', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': idempotencyKey },
    })
  ).data;
}

export function listMovements(params) {
  return apiRequest(`/admin/inventory/movements${toQueryString(params)}`);
}

export function listLowStock(params) {
  return apiRequest(`/admin/inventory/low-stock${toQueryString(params)}`);
}
