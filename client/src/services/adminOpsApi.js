import { apiRequest } from './apiClient.js';
import { toQueryString } from './catalogApi.js';

// Admin operations (Phase 6). Every route is admin-only on the server.

const enc = encodeURIComponent;
const data = async (promise) => (await promise).data;

export const getDashboard = () => data(apiRequest('/admin/dashboard'));

// Orders
export const listAdminOrders = (params) => apiRequest(`/admin/orders${toQueryString(params)}`);
export const getAdminOrder = (orderNumber) => data(apiRequest(`/admin/orders/${enc(orderNumber)}`));
export const transitionOrder = (orderNumber, body) =>
  data(apiRequest(`/admin/orders/${enc(orderNumber)}/transitions`, { method: 'POST', body }));
export const adminCancelOrder = (orderNumber, reason) =>
  data(
    apiRequest(`/admin/orders/${enc(orderNumber)}/cancel`, { method: 'POST', body: { reason } }),
  );
export const changeShippingFee = (orderNumber, body) =>
  data(apiRequest(`/admin/orders/${enc(orderNumber)}/shipping-fee`, { method: 'PATCH', body }));
export const recordRefund = (orderNumber, body) =>
  data(apiRequest(`/admin/orders/${enc(orderNumber)}/refunds`, { method: 'POST', body }));
export const setAdminNote = (orderNumber, adminNote) =>
  data(
    apiRequest(`/admin/orders/${enc(orderNumber)}/note`, {
      method: 'PATCH',
      body: { adminNote },
    }),
  );

// Vouchers
export const listVouchers = (params) => apiRequest(`/admin/vouchers${toQueryString(params)}`);
export const createVoucher = (body) =>
  data(apiRequest('/admin/vouchers', { method: 'POST', body }));
export const updateVoucher = (id, body) =>
  data(apiRequest(`/admin/vouchers/${enc(id)}`, { method: 'PATCH', body }));

// Reviews
export const listAdminReviews = (params) => apiRequest(`/admin/reviews${toQueryString(params)}`);
export const moderateReview = (id, body) =>
  data(apiRequest(`/admin/reviews/${enc(id)}/moderate`, { method: 'POST', body }));

// Customers and admins
export const listCustomers = (params) => apiRequest(`/admin/customers${toQueryString(params)}`);
export const getCustomer = (id) => data(apiRequest(`/admin/customers/${enc(id)}`));
export const setCustomerStatus = (id, isActive) =>
  data(apiRequest(`/admin/customers/${enc(id)}/status`, { method: 'POST', body: { isActive } }));
export const listAdmins = () => data(apiRequest('/admin/admins'));
export const createAdmin = (body) => data(apiRequest('/admin/admins', { method: 'POST', body }));

// Audit log
export const listAuditLogs = (params) => apiRequest(`/admin/audit-logs${toQueryString(params)}`);
