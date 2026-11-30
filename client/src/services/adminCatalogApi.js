import { apiRequest } from './apiClient.js';
import { toQueryString } from './catalogApi.js';

// Admin catalogue endpoints. The API checks the admin role on every call.

export async function getAdminCategories() {
  return (await apiRequest('/admin/categories')).data;
}

export async function createCategory(body) {
  return (await apiRequest('/admin/categories', { method: 'POST', body })).data;
}

export async function updateCategory(id, body) {
  return (await apiRequest(`/admin/categories/${id}`, { method: 'PATCH', body })).data;
}

export async function deleteCategory(id) {
  await apiRequest(`/admin/categories/${id}`, { method: 'DELETE' });
}

export function listAdminProducts(params) {
  return apiRequest(`/admin/products${toQueryString(params)}`);
}

export async function getAdminProduct(id) {
  return (await apiRequest(`/admin/products/${id}`)).data;
}

export async function createProduct(body) {
  return (await apiRequest('/admin/products', { method: 'POST', body })).data;
}

/** body must include the `version` that was read. */
export async function updateProduct(id, body) {
  return (await apiRequest(`/admin/products/${id}`, { method: 'PATCH', body })).data;
}

export async function setProductStatus(id, status) {
  return (await apiRequest(`/admin/products/${id}/status`, { method: 'POST', body: { status } }))
    .data;
}

export async function setProductOptions(id, { version, options }) {
  return (
    await apiRequest(`/admin/products/${id}/options`, {
      method: 'PUT',
      body: { version, options },
    })
  ).data;
}

export async function createVariants(id, variants) {
  return (
    await apiRequest(`/admin/products/${id}/variants`, { method: 'POST', body: { variants } })
  ).data;
}

export async function updateVariant(id, body) {
  return (await apiRequest(`/admin/variants/${id}`, { method: 'PATCH', body })).data;
}

export async function uploadProductImage(id, file, alt = '') {
  const form = new FormData();
  form.append('alt', alt);
  form.append('image', file);
  return (await apiRequest(`/admin/products/${id}/images`, { method: 'POST', body: form })).data;
}

export async function updateProductImage(id, imageId, alt) {
  return (
    await apiRequest(`/admin/products/${id}/images/${imageId}`, { method: 'PATCH', body: { alt } })
  ).data;
}

export async function reorderProductImages(id, imageIds) {
  return (
    await apiRequest(`/admin/products/${id}/images/order`, { method: 'PUT', body: { imageIds } })
  ).data;
}

export async function deleteProductImage(id, imageId) {
  return (await apiRequest(`/admin/products/${id}/images/${imageId}`, { method: 'DELETE' })).data;
}
