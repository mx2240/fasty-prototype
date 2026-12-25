import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  FALLBACK_DELIVERY_FEE_GHS,
  DEFAULT_DELIVERY_AREA,
  MAX_QUANTITY_PER_ITEM,
  SAMPLE_DELIVERY_AREAS,
  STORAGE_KEYS
} from '../config/storefront.js';
import { getCheckoutConfig, getProducts } from '../api/endpoints.js';
import {
  calculateCartTotals,
  clampQuantity,
  getStoredQuantity,
  normalizeStoredCart
} from '../utils/cartMath.js';

const CartContext = createContext(null);

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable; the in-memory cart still works for this session.
  }
}

export function CartProvider({ children }) {
  const [rawItems, setRawItems] = useState(() =>
    normalizeStoredCart(readStorage(STORAGE_KEYS.cart, []))
  );
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [catalogue, setCatalogue] = useState([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [deliveryFeeGhs, setDeliveryFeeGhs] = useState(FALLBACK_DELIVERY_FEE_GHS);
  const [deliveryArea, setDeliveryAreaState] = useState(() => {
    const stored = readStorage(STORAGE_KEYS.location, DEFAULT_DELIVERY_AREA);
    return SAMPLE_DELIVERY_AREAS.includes(stored) ? stored : DEFAULT_DELIVERY_AREA;
  });

  // Synchronous mirror for event handlers so quantities are computed accurately.
  const rawItemsRef = useRef(rawItems);
  rawItemsRef.current = rawItems;

  const commitItems = useCallback((next) => {
    const normalized = normalizeStoredCart(next);
    rawItemsRef.current = normalized;
    setRawItems(normalized);
    // Basket changes can invalidate a promo's minimum spend or eligibility.
    setAppliedPromo(null);
  }, []);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.cart, rawItems);
  }, [rawItems]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    Promise.all([getProducts({}, controller.signal), getCheckoutConfig()])
      .then(([productsPayload, configPayload]) => {
        if (cancelled) return;
        setCatalogue(productsPayload.data || []);
        if (Number.isFinite(Number(configPayload.data?.deliveryFeeGhs))) {
          setDeliveryFeeGhs(Number(configPayload.data.deliveryFeeGhs));
        }
      })
      .catch(() => {
        // Catalog or config failures are surfaced on the pages that need them.
      })
      .finally(() => {
        if (!cancelled) setIsCatalogLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const setDeliveryArea = useCallback((area) => {
    if (!SAMPLE_DELIVERY_AREAS.includes(area)) return;
    setDeliveryAreaState(area);
    writeStorage(STORAGE_KEYS.location, area);
  }, []);

  const addItem = useCallback(
    (product, quantity = 1) => {
      const stock = Number.isFinite(Number(product?.stock))
        ? Number(product.stock)
        : MAX_QUANTITY_PER_ITEM;
      if (!product?.id || stock < 1) {
        return { added: 0, reason: 'unavailable' };
      }
      const targetQty = clampQuantity(quantity, stock);
      const limit = Math.min(MAX_QUANTITY_PER_ITEM, stock);
      const next = normalizeStoredCart(rawItemsRef.current);
      const index = next.findIndex((item) => item.productId === product.id);
      const currentQty = index >= 0 ? next[index].quantity : 0;
      const updated = Math.min(limit, currentQty + targetQty);
      const added = updated - currentQty;

      if (added > 0) {
        if (index >= 0) next[index] = { productId: product.id, quantity: updated };
        else next.push({ productId: product.id, quantity: updated });
        commitItems(next);
      }
      setCatalogue((current) =>
        current.some((item) => item.id === product.id) ? current : [...current, product]
      );

      return { added, reason: added ? 'added' : 'limit' };
    },
    [commitItems]
  );

  const setQuantity = useCallback(
    (productId, quantity) => {
      const clamped = clampQuantity(quantity, MAX_QUANTITY_PER_ITEM);
      commitItems(
        normalizeStoredCart(rawItemsRef.current).map((item) =>
          item.productId === productId ? { ...item, quantity: clamped } : item
        )
      );
    },
    [commitItems]
  );

  const removeItem = useCallback(
    (productId) => {
      commitItems(
        normalizeStoredCart(rawItemsRef.current).filter((item) => item.productId !== productId)
      );
    },
    [commitItems]
  );

  const clearCart = useCallback(() => commitItems([]), [commitItems]);

  const totals = useMemo(
    () => calculateCartTotals(rawItems, catalogue, deliveryFeeGhs),
    [rawItems, catalogue, deliveryFeeGhs]
  );
  const rawItemCount = useMemo(
    () => normalizeStoredCart(rawItems).reduce((sum, item) => sum + item.quantity, 0),
    [rawItems]
  );
  const getQuantity = useCallback(
    (productId) => getStoredQuantity(rawItemsRef.current, productId),
    [rawItems]
  );

  const value = useMemo(
    () => ({
      rawItems,
      catalogue,
      isCatalogLoading,
      deliveryFeeGhs,
      deliveryArea,
      setDeliveryArea,
      appliedPromo,
      setAppliedPromo,
      ...totals,
      rawItemCount,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
      getQuantity
    }),
    [
      rawItems,
      catalogue,
      isCatalogLoading,
      deliveryFeeGhs,
      deliveryArea,
      setDeliveryArea,
      appliedPromo,
      totals,
      rawItemCount,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
      getQuantity
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within a CartProvider');
  return context;
}
