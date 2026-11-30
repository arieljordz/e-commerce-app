import { apiRequest } from './apiClient.js';

export async function getCurrentUser({ signal } = {}) {
  const { data } = await apiRequest('/auth/me', { signal });
  return data.user;
}

export async function login({ email, password }) {
  const { data } = await apiRequest('/auth/login', { method: 'POST', body: { email, password } });
  return data.user;
}

export async function register({ name, email, password, privacyConsent }) {
  const { data } = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name, email, password, privacyConsent },
  });
  return data.user;
}

export async function logout() {
  await apiRequest('/auth/logout', { method: 'POST' });
}

export async function requestPasswordReset({ email }) {
  const { data } = await apiRequest('/auth/forgot-password', { method: 'POST', body: { email } });
  return data.message;
}

export async function resetPassword({ token, password }) {
  await apiRequest('/auth/reset-password', { method: 'POST', body: { token, password } });
}

export async function updateProfile({ name, phone }) {
  const { data } = await apiRequest('/me', { method: 'PATCH', body: { name, phone } });
  return data.user;
}

export async function changePassword({ currentPassword, newPassword }) {
  await apiRequest('/me/password', { method: 'POST', body: { currentPassword, newPassword } });
}
