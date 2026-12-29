"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { subtractPurchasedCartItems } from "@/lib/checkout-success";
import { changeCartVariant, normalizeItems } from "@/lib/cart-items";
import type { CartItem } from "@/lib/checkout-security";

export type { CartItem };

const STORAGE_KEY = "mars-cart-v1";

type CartContextValue = {
  items: CartItem[];
  itemCount: number;
  isHydrated: boolean;
  addItem: (variantId: number, quantity?: number) => void;
  updateQuantity: (variantId: number, quantity: number) => void;
  changeVariant: (variantId: number, newVariantId: number) => void;
  getCheckoutAttemptId: () => string;
  resetCheckoutAttempt: (id: string) => void;
  removeItem: (variantId: number) => void;
  removePurchasedItems: (purchasedItems: CartItem[]) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function cartItemsEqual(left: CartItem[], right: CartItem[]) {
  return (
    left.length === right.length &&
    left.every(
      (item, index) =>
        item.variantId === right[index]?.variantId &&
        item.quantity === right[index]?.quantity,
    )
  );
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    try {
      const storedCart = window.localStorage.getItem(STORAGE_KEY);
      setItems(storedCart ? normalizeItems(JSON.parse(storedCart)) : []);
    } catch {
      setItems([]);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) {
        return;
      }

      let nextItems: CartItem[];

      try {
        nextItems = event.newValue
          ? normalizeItems(JSON.parse(event.newValue))
          : [];
      } catch {
        nextItems = [];
      }

      setItems((currentItems) =>
        cartItemsEqual(currentItems, nextItems) ? currentItems : nextItems,
      );
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Keep the in-memory cart usable if browser storage is unavailable.
    }
  }, [items, isHydrated]);

  const addItem = useCallback((variantId: number, quantity = 1) => {
    setItems((currentItems) =>
      normalizeItems([...currentItems, { variantId, quantity }]),
    );
  }, []);

  const updateQuantity = useCallback((variantId: number, quantity: number) => {
    setItems((currentItems) =>
      normalizeItems(
        currentItems.map((item) =>
          item.variantId === variantId ? { ...item, quantity } : item,
        ),
      ),
    );
  }, []);

  const changeVariant = useCallback(
    (variantId: number, newVariantId: number) => {
      setItems((current) =>
        changeCartVariant(current, variantId, newVariantId),
      );
    },
    [],
  );

  // Keep an uncertain checkout retryable even if the cart overlay closes.
  const attempt = useRef<{ items: CartItem[]; id: string } | null>(null);
  const getCheckoutAttemptId = useCallback(() => {
    if (attempt.current?.items !== items) {
      attempt.current = { items, id: crypto.randomUUID() };
    }
    return attempt.current.id;
  }, [items]);
  const resetCheckoutAttempt = useCallback((id: string) => {
    if (attempt.current?.id === id) attempt.current = null;
  }, []);

  const removeItem = useCallback((variantId: number) => {
    setItems((currentItems) =>
      currentItems.filter((item) => item.variantId !== variantId),
    );
  }, []);

  const removePurchasedItems = useCallback((purchasedItems: CartItem[]) => {
    setItems((currentItems) =>
      subtractPurchasedCartItems(currentItems, purchasedItems),
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const value = useMemo(
    () => ({
      items,
      itemCount: items.reduce((total, item) => total + item.quantity, 0),
      isHydrated,
      addItem,
      updateQuantity,
      changeVariant,
      getCheckoutAttemptId,
      resetCheckoutAttempt,
      removeItem,
      removePurchasedItems,
      clearCart,
    }),
    [
      items,
      isHydrated,
      addItem,
      updateQuantity,
      changeVariant,
      getCheckoutAttemptId,
      resetCheckoutAttempt,
      removeItem,
      removePurchasedItems,
      clearCart,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

// A streamed page can hydrate after the provider has already read local
// storage. Match its server snapshot until that particular consumer mounts.
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function useCart() {
  const context = useContext(CartContext);
  const mounted = useSyncExternalStore(
    subscribe,
    clientSnapshot,
    serverSnapshot,
  );

  if (!context) {
    throw new Error("useCart must be used within a CartProvider.");
  }

  return mounted
    ? context
    : { ...context, items: [], isHydrated: false, itemCount: 0 };
}
