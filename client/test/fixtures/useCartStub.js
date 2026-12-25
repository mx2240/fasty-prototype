const DEFAULT_CART = {
  lines: [],
  rawItems: [],
  catalogue: [],
  isCatalogLoading: false,
  deliveryFeeGhs: 12,
  deliveryArea: 'Adum',
  setDeliveryArea: () => {},
  subtotalGhs: 0,
  totalGhs: 0,
  rawItemCount: 0,
  missingProductIds: [],
  appliedPromo: null,
  setAppliedPromo: () => {},
  setQuantity: () => {},
  removeItem: () => {},
  addItem: () => ({ added: 0, reason: 'unavailable' }),
  clearCart: () => {},
  getQuantity: () => 0
};

/** Test double for CartContext that serves preloaded basket and promo state. */
export function CartProvider({ children }) {
  return children;
}

export function useCart() {
  return globalThis.__FASTY_CART__ || DEFAULT_CART;
}
