import { apiRequest } from './apiClient.js';

function toQueryString(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Public store details: { storeName, contactEmail, contactPhone, shippingFeeCentavos, … } */
export async function getStoreInfo({ signal } = {}) {
  const { data } = await apiRequest('/store', { signal });
  return data;
}

/** Active category tree: [{ id, name, slug, children: [...] }] */
export async function getCategories({ signal } = {}) {
  const { data } = await apiRequest('/categories', { signal });
  return data;
}

/** { data: ProductCard[], meta: { page, limit, total, totalPages } } */
export function listProducts(params, { signal } = {}) {
  return apiRequest(`/products${toQueryString(params)}`, { signal });
}

export async function getProduct(slug, { signal } = {}) {
  const { data } = await apiRequest(`/products/${encodeURIComponent(slug)}`, { signal });
  return data;
}

export { toQueryString };
