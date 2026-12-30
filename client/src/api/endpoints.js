import { apiRequest } from './client.js';

export const PREPAID_REQUEST_TIMEOUT_MS = 30_000;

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

export const getCheckoutConfig = ({ signal } = {}) =>
  apiRequest('/orders/config', { signal });

export const validatePromoCode = (payload) =>
  apiRequest('/orders/promo/validate', { method: 'POST', body: payload });

export const createOrder = (payload) =>
  apiRequest('/orders', { method: 'POST', body: payload });

export const createPrepaidOrder = (
  payload,
  demoToken,
  idempotencyKey,
  { timeoutMs = PREPAID_REQUEST_TIMEOUT_MS } = {}
) =>
  apiRequest('/orders/prepaid', {
    method: 'POST',
    body: payload,
    demoToken,
    idempotencyKey,
    timeoutMs
  });

export const getMyOrders = (demoToken) =>
  apiRequest('/orders/me', { demoToken });

export const getOrderPaymentStatus = (
  orderNumber,
  demoToken,
  { timeoutMs } = {}
) => apiRequest(`/orders/${encodeURIComponent(orderNumber)}/payment`, { demoToken, timeoutMs });

export const attemptOrderPayment = (
  orderNumber,
  payload,
  demoToken,
  idempotencyKey,
  { timeoutMs = PREPAID_REQUEST_TIMEOUT_MS } = {}
) =>
  apiRequest(`/orders/${encodeURIComponent(orderNumber)}/payment`, {
    method: 'POST',
    body: payload,
    demoToken,
    idempotencyKey,
    timeoutMs
  });

export const getOrder = (orderNumber, token, { timeoutMs } = {}) =>
  apiRequest(`/orders/${encodeURIComponent(orderNumber)}`, { demoToken: token, timeoutMs });

export const requestOrderCancellation = (orderNumber, body, token) =>
  apiRequest(`/orders/${encodeURIComponent(orderNumber)}/cancel`, {
    method: 'POST',
    body,
    demoToken: token
  });

export const getDemoUsers = (accessKey) =>
  apiRequest('/auth/demo-users', { demoAccessKey: accessKey });

export const getDemoConfig = () => apiRequest('/auth/demo-config');

export const demoLogin = (email, accessKey) =>
  apiRequest('/auth/demo-login', { method: 'POST', body: { email }, demoAccessKey: accessKey });

export const getMe = (demoToken) => apiRequest('/auth/me', { demoToken });

export const demoLogout = (demoToken) =>
  apiRequest('/auth/demo-logout', { method: 'POST', demoToken });

export const getTheme = () => apiRequest('/theme');

export const saveTheme = (themeId, demoToken) =>
  apiRequest('/theme', { method: 'PUT', body: { themeId }, demoToken });

/* ------------------------------------------------------------------ */
/* Admin dashboard, administration and storefront promotions         */
/* ------------------------------------------------------------------ */

const buildQuery = (params = {}) => {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, value);
    }
  }
  const query = searchParams.toString();
  return query ? `?${query}` : '';
};

/* Admin dashboard */
export const getAdminDashboard = (token) =>
  apiRequest('/admin/dashboard', { demoToken: token });

/* Admin products */
export const listAdminProducts = ({ search, category } = {}, token) =>
  apiRequest(`/admin/products${buildQuery({ search, category })}`, { demoToken: token });

export const getAdminProduct = (id, token) =>
  apiRequest(`/admin/products/${encodeURIComponent(id)}`, { demoToken: token });

export const createAdminProduct = (payload, token) =>
  apiRequest('/admin/products', { method: 'POST', body: payload, demoToken: token });

export const updateAdminProduct = (id, patch, token) =>
  apiRequest(`/admin/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, demoToken: token });

export const toggleAdminProduct = (id, token) =>
  apiRequest(`/admin/products/${encodeURIComponent(id)}/toggle`, { method: 'POST', demoToken: token });

/* Admin inventory */
export const listAdminInventory = ({ search } = {}, token) =>
  apiRequest(`/admin/inventory${buildQuery({ search })}`, { demoToken: token });

export const getAdminInventory = (id, token) =>
  apiRequest(`/admin/inventory/${encodeURIComponent(id)}`, { demoToken: token });

export const adjustInventory = (id, { quantity, reason, note } = {}, token) =>
  apiRequest(`/admin/inventory/${encodeURIComponent(id)}/adjust`, {
    method: 'POST',
    body: { quantity, reason, note },
    demoToken: token
  });

export const listInventoryMovements = (id, token) =>
  apiRequest(`/admin/inventory/${encodeURIComponent(id)}/movements`, { demoToken: token });

/* Admin orders */
export const listAdminOrders = ({ status, search, customer } = {}, token) =>
  apiRequest(`/admin/orders${buildQuery({ status, search, customer })}`, { demoToken: token });

export const getAdminOrder = (orderNumber, token) =>
  apiRequest(`/admin/orders/${encodeURIComponent(orderNumber)}`, { demoToken: token });

export const updateOrderStatus = (orderNumber, { status }, token) =>
  apiRequest(`/admin/orders/${encodeURIComponent(orderNumber)}`, {
    method: 'PATCH',
    body: { status },
    demoToken: token
  });
export const listCancellationRequests = (token) =>
  apiRequest('/admin/cancellations', { demoToken: token });
export const decideCancellation = (orderNumber, body, token) =>
  apiRequest(`/admin/orders/${encodeURIComponent(orderNumber)}/cancellation`, {
    method: 'POST',
    body,
    demoToken: token
  });

/* Admin promotions */
export const listPromotions = (token) => apiRequest('/admin/promotions', { demoToken: token });

export const getAdminPromotion = (id, token) =>
  apiRequest(`/admin/promotions/${encodeURIComponent(id)}`, { demoToken: token });

export const createPromotion = (payload, token) =>
  apiRequest('/admin/promotions', { method: 'POST', body: payload, demoToken: token });

export const updatePromotion = (id, patch, token) =>
  apiRequest(`/admin/promotions/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, demoToken: token });

export const togglePromotion = (id, token) =>
  apiRequest(`/admin/promotions/${encodeURIComponent(id)}/toggle`, { method: 'POST', demoToken: token });

/* Admin banners */
export const listBanners = (token) => apiRequest('/admin/banners', { demoToken: token });

export const getAdminBanner = (id, token) =>
  apiRequest(`/admin/banners/${encodeURIComponent(id)}`, { demoToken: token });

export const createBanner = (payload, token) =>
  apiRequest('/admin/banners', { method: 'POST', body: payload, demoToken: token });

export const updateBanner = (id, patch, token) =>
  apiRequest(`/admin/banners/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, demoToken: token });

export const toggleBanner = (id, token) =>
  apiRequest(`/admin/banners/${encodeURIComponent(id)}/toggle`, { method: 'POST', demoToken: token });

/* Admin users */
export const listAdminUsers = (token) => apiRequest('/admin/users', { demoToken: token });

export const getAdminUser = (id, token) =>
  apiRequest(`/admin/users/${encodeURIComponent(id)}`, { demoToken: token });

export const updateUser = (id, { isActive }, token) =>
  apiRequest(`/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { isActive },
    demoToken: token
  });

/* Admin settings */
export const getAdminSettings = (token) => apiRequest('/admin/settings', { demoToken: token });

export const updateAdminSettings = (patch, token) =>
  apiRequest('/admin/settings', { method: 'PATCH', body: patch, demoToken: token });

const admin = (path, options = {}, token) =>
  apiRequest(`/admin${path}`, { ...options, demoToken: token });

/* Storefront promotions and banners (public) */
export const getStorefrontPromotions = () => apiRequest('/catalog/promotions');

export const getStorefrontBanners = () => apiRequest('/catalog/banners');
export const getStorefrontHero = () => apiRequest('/catalog/hero');
export const getAdminHero = (token) => apiRequest('/admin/hero', { demoToken: token });
export const updateAdminHero = (patch, token) =>
  apiRequest('/admin/hero', { method: 'PATCH', body: patch, demoToken: token });

const warehouse = (path, options = {}, token) =>
  apiRequest(`/warehouse${path}`, { ...options, demoToken: token });
export const getWarehouseOverview = (token) => warehouse('/overview', {}, token);
export const listWarehouseOrders = (params = {}, token) =>
  warehouse(`/orders?${new URLSearchParams(params)}`, {}, token);
export const getWarehouseOrder = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}`, {}, token);
export const claimWarehouseOrder = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/claim`, { method: 'POST' }, token);
export const pickWarehouseItem = (orderNumber, productId, body, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/pick/${encodeURIComponent(productId)}`, { method: 'POST', body }, token);
export const lookupWarehouseBarcode = (barcode, token) =>
  warehouse(`/barcodes/${encodeURIComponent(barcode)}`, {}, token);
export const scanWarehouseBarcode = (barcode, orderNumber, token) =>
  warehouse('/scan', { method: 'POST', body: { barcode, orderNumber } }, token);
export const finishWarehousePicking = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/finish-picking`, { method: 'POST' }, token);
export const startWarehousePacking = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/start-packing`, { method: 'POST' }, token);
export const createWarehouseBag = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/bags`, { method: 'POST' }, token);
export const assignWarehouseBagItem = (orderNumber, bagId, body, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/bags/${encodeURIComponent(bagId)}/items`, { method: 'POST', body }, token);
export const packWarehouseBag = (orderNumber, bagId, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/bags/${encodeURIComponent(bagId)}/pack`, { method: 'POST' }, token);
export const markWarehouseReady = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/ready`, { method: 'POST' }, token);
export const completeWarehousePickup = (orderNumber, verification, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/pickup`, { method: 'POST', body: { verification } }, token);
export const recordWarehouseHandover = (orderNumber, token) =>
  warehouse(`/orders/${encodeURIComponent(orderNumber)}/handover`, { method: 'POST' }, token);
export const verifyWarehouseQr = (reference, orderNumber, token) =>
  warehouse('/qr/verify', { method: 'POST', body: { reference, orderNumber } }, token);
export const listWarehouseInventory = (params = {}, token) =>
  warehouse(`/inventory?${new URLSearchParams(params)}`, {}, token);
export const adjustWarehouseInventory = (productId, body, token) =>
  warehouse(`/inventory/${encodeURIComponent(productId)}/adjust`, { method: 'POST', body }, token);
export const listWarehouseMovements = (productId, token) =>
  warehouse(`/inventory/${encodeURIComponent(productId)}/movements`, {}, token);
export const listWarehouseActivity = (params = {}, token) =>
  warehouse(`/activity?${new URLSearchParams(params)}`, {}, token);

const rider = (path, options = {}, token) =>
  apiRequest(`/rider${path}`, { ...options, demoToken: token });
export const getRiderOverview = (token) => rider('/overview', {}, token);
export const listRiderAvailableOrders = (token) => rider('/available-orders', {}, token);
export const claimRiderOrder = (orderNumber, token) =>
  rider(`/available-orders/${encodeURIComponent(orderNumber)}/claim`, { method: 'POST' }, token);
export const listRiderDeliveries = (params = {}, token) =>
  rider(`/deliveries?${new URLSearchParams(params)}`, {}, token);
export const getRiderDelivery = (orderNumber, token) =>
  rider(`/deliveries/${encodeURIComponent(orderNumber)}`, {}, token);
export const collectRiderDelivery = (orderNumber, bagIds, token) =>
  rider(`/deliveries/${encodeURIComponent(orderNumber)}/collect`, {
    method: 'POST',
    body: { bagIds }
  }, token);
export const verifyRiderQr = (orderNumber, reference, token) =>
  rider(`/deliveries/${encodeURIComponent(orderNumber)}/verify-qr`, { method: 'POST', body: { reference } }, token);
export const completeRiderDelivery = (orderNumber, pin, token) =>
  rider(`/deliveries/${encodeURIComponent(orderNumber)}/deliver`, { method: 'POST', body: { pin } }, token);
export const reportRiderIssue = (orderNumber, body, token) =>
  rider(`/deliveries/${encodeURIComponent(orderNumber)}/issue`, { method: 'POST', body }, token);
export const listRiderActivity = (token) => rider('/activity', {}, token);
export const listAdminDeliveries = (params = {}, token) =>
  admin(`/deliveries?${new URLSearchParams(params)}`, {}, token);
export const listAdminDeliveryIssues = (token) => admin('/deliveries/issues', {}, token);
export const assignAdminRider = (orderNumber, riderId, token) =>
  admin(`/deliveries/${encodeURIComponent(orderNumber)}/assign`, { method: 'POST', body: { riderId } }, token);
