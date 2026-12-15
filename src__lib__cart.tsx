'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { CartItem } from '@/lib/types';

const KEY = 'dinarpay.cart.v1';
const PROMO_KEY = 'dinarpay.promo.v1';

interface CartState {
  items: CartItem[];
  count: number;
  subtotal: number;
  promo: { code: string; discount_percent: number } | null;
  hydrated: boolean;
  addItem: (item: CartItem) => void;
  setQuantity: (key: string, q: number) => void;
  removeItem: (key: string) => void;
  setPromo: (p: { code: string; discount_percent: number } | null) => void;
  clear: () => void;
}

const Ctx = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [promo, setPromoState] = useState<CartState['promo']>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setItems(JSON.parse(raw));
      const p = localStorage.getItem(PROMO_KEY);
      if (p) setPromoState(JSON.parse(p));
    } catch {
      /* corrupted storage: start empty */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
      if (promo) localStorage.setItem(PROMO_KEY, JSON.stringify(promo));
      else localStorage.removeItem(PROMO_KEY);
    } catch {
      /* storage full / blocked */
    }
  }, [items, promo, hydrated]);

  const addItem = useCallback((item: CartItem) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.key === item.key);
      if (existing && existing.kind === 'variant' && item.kind === 'variant') {
        return prev.map((i) => (i.key === item.key && i.kind === 'variant' ? { ...i, quantity: Math.min(10, i.quantity + item.quantity) } : i));
      }
      return [...prev, item];
    });
  }, []);

  const setQuantity = useCallback((key: string, q: number) => {
    setItems((prev) => prev.map((i) => (i.key === key && i.kind === 'variant' ? { ...i, quantity: Math.max(1, Math.min(10, q)) } : i)));
  }, []);
  const removeItem = useCallback((key: string) => setItems((prev) => prev.filter((i) => i.key !== key)), []);
  const clear = useCallback(() => {
    setItems([]);
    setPromoState(null);
  }, []);

  const value = useMemo<CartState>(
    () => ({
      items,
      count: items.reduce((n, i) => n + i.quantity, 0),
      subtotal: items.reduce((n, i) => n + i.unitPrice * i.quantity, 0),
      promo,
      hydrated,
      addItem,
      setQuantity,
      removeItem,
      setPromo: setPromoState,
      clear,
    }),
    [items, promo, hydrated, addItem, setQuantity, removeItem, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart must be used inside <CartProvider>');
  return v;
}
