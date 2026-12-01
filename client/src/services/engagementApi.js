import { apiRequest } from './apiClient.js';
import { toQueryString } from './catalogApi.js';

// Notifications of the signed-in user (customers and admins).
export const listNotifications = (params) =>
  apiRequest(`/me/notifications${toQueryString(params)}`);
export async function getUnreadCount() {
  return (await apiRequest('/me/notifications/unread-count')).data.unreadCount;
}
export async function markNotificationRead(id) {
  return (await apiRequest(`/me/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }))
    .data;
}
export async function markAllNotificationsRead() {
  return (await apiRequest('/me/notifications/read-all', { method: 'POST' })).data;
}

// Product reviews
export const listProductReviews = (slug, params) =>
  apiRequest(`/products/${encodeURIComponent(slug)}/reviews${toQueryString(params)}`);
export async function submitReview(productId, body) {
  return (
    await apiRequest(`/products/${encodeURIComponent(productId)}/reviews`, {
      method: 'POST',
      body,
    })
  ).data;
}
