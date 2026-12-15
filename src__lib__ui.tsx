'use client';

import { createContext, useContext, useMemo, useState } from 'react';

interface UiState {
  cartOpen: boolean;
  searchOpen: boolean;
  chatOpen: boolean;
  setCartOpen: (v: boolean) => void;
  setSearchOpen: (v: boolean) => void;
  setChatOpen: (v: boolean) => void;
}
const Ctx = createContext<UiState | null>(null);

/** Open/close state for the cart drawer, Cmd+K search and the floating Discord chat. */
export function UiProvider({ children }: { children: React.ReactNode }) {
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const value = useMemo(() => ({ cartOpen, searchOpen, chatOpen, setCartOpen, setSearchOpen, setChatOpen }), [cartOpen, searchOpen, chatOpen]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUi() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useUi must be used inside <UiProvider>');
  return v;
}
