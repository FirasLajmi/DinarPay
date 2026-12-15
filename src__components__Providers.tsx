'use client';

import { useEffect } from 'react';
import { AuthProvider } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { ToastProvider } from '@/lib/toast';
import { UiProvider } from '@/lib/ui';

/** Captures ?ref=CODE from shared referral links so the cart can auto-apply it later. */
function RefCapture() {
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get('ref');
      if (ref && /^[A-Za-z0-9_-]{3,24}$/.test(ref)) localStorage.setItem('dinarpay.ref', ref.toUpperCase());
    } catch {
      /* ignore */
    }
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <CartProvider>
          <UiProvider>
            <RefCapture />
            {children}
          </UiProvider>
        </CartProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
