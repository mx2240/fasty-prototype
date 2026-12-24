import { apiRequest } from './client.js';

export const getHealth = () => apiRequest('/health');

export const getProducts = ({ category, search } = {}, signal) => {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (search) params.set('search', search);
  const query = params.toString();
  return apiRequest(`/catalog${query ? `?${query}` : ''}`, { signal });
};

export const getProductById = (id, signal) =>
  apiRequest(`/catalog/${encodeURIComponent(id)}`, { signal });

export const getCategories = () => apiRequest('/catalog/categories');

export const getCheckoutConfig = () => apiRequest('/orders/config');

export const createOrder = (payload) =>
  apiRequest('/orders', { method: 'POST', body: payload });

export const getOrder = (orderNumber) =>
  apiRequest(`/orders/${encodeURIComponent(orderNumber)}`);

export const getDemoUsers = () => apiRequest('/auth/demo-users');

export const demoLogin = (email) =>
  apiRequest('/auth/demo-login', { method: 'POST', body: { email } });

export const getMe = (demoToken) => apiRequest('/auth/me', { demoToken });

export const demoLogout = (demoToken) =>
  apiRequest('/auth/demo-logout', { method: 'POST', demoToken });

export const getTheme = () => apiRequest('/theme');

export const saveTheme = (themeId, demoToken) =>
  apiRequest('/theme', { method: 'PUT', body: { themeId }, demoToken });
