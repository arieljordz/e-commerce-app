import { apiRequest } from './apiClient.js';
import { toQueryString } from './catalogApi.js';

/** { variantId, type: 'restock' | 'adjustment', quantityDelta, reason } */
export async function adjustStock(body) {
  return (await apiRequest('/admin/inventory/adjustments', { method: 'POST', body })).data;
}

export function listMovements(params) {
  return apiRequest(`/admin/inventory/movements${toQueryString(params)}`);
}

export function listLowStock(params) {
  return apiRequest(`/admin/inventory/low-stock${toQueryString(params)}`);
}
