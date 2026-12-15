'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { Price } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useToast } from '@/lib/toast';
import { useUi } from '@/lib/ui';
import { friendlyError } from '@/lib/utils';

export function CartDrawer() {
  const { cartOpen, setCartOpen } = useUi();
  const { user } = useAuth();
  const toast = useToast();
  const { items, subtotal, promo, setPromo, setQuantity, removeItem } = useCart();
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setCartOpen(false);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [cartOpen, setCartOpen]);

  const discount = promo ? Math.round(subtotal * promo.discount_percent) / 100 : 0;
  const total = subtotal - discount;

  async function apply() {
    const c = code.trim();
    if (!c) return;
    if (!user) return toast.info('Sign in to apply a code.');
    setChecking(true);
    const { data, error } = await supabaseBrowser().rpc('check_promo_code', { p_code: c });
    setChecking(false);
    const res = data as { valid: boolean; code?: string; discount_percent?: number; error?: string } | null;
    if (error || !res?.valid) return toast.error(friendlyError(error ?? res?.error ?? 'PROMO_INVALID'));
    setPromo({ code: res.code!, discount_percent: Number(res.discount_percent) });
    setCode('');
    toast.success(`Code ${res.code} applied: −${res.discount_percent}%`);
  }

  if (!cartOpen) return null;
  return (
    <div className="fixed inset-0 z-[85]" role="dialog" aria-modal aria-label="Shopping cart">
      <div className="absolute inset-0 bg-black/70" onClick={() => setCartOpen(false)} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md animate-pop flex-col border-l border-white/10 bg-surface">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <h2 className="font-display text-lg font-bold text-white">Your cart</h2>
          <button onClick={() => setCartOpen(false)} aria-label="Close cart" className="rounded-full p-2 text-zinc-400 hover:bg-hover hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <ShoppingBag className="h-10 w-10 text-zinc-600" />
            <p className="font-semibold text-white">Your cart is empty</p>
            <Link href="/shop" onClick={() => setCartOpen(false)} className="btn-primary">Browse the shop</Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 space-y-3 overflow-y-auto p-4">
              {items.map((i) => {
                const meta = i.kind === 'custom'
                  ? [`${i.custom.platform}`, i.custom.target].filter(Boolean).join(' · ')
                  : [i.target.riot_id, i.target.region, i.target.target, i.target.email].filter(Boolean).join(' · ');
                return (
                  <li key={i.key} className="rounded-xl border border-white/[0.07] bg-canvas p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{i.kind === 'custom' ? `Custom USD $${i.custom.usd_amount}` : i.productTitle}</p>
                        {i.kind === 'variant' && <p className="truncate text-xs text-gray-400">{i.variantName}</p>}
                        {meta && <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">{meta}</p>}
                      </div>
                      <button onClick={() => removeItem(i.key)} aria-label="Remove" className="text-zinc-500 hover:text-crimson"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      {i.kind === 'variant' ? (
                        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-pill">
                          <button className="p-1.5 text-zinc-300 hover:text-white" onClick={() => setQuantity(i.key, i.quantity - 1)} aria-label="Decrease"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="num w-5 text-center text-sm text-white">{i.quantity}</span>
                          <button className="p-1.5 text-zinc-300 hover:text-white" onClick={() => setQuantity(i.key, i.quantity + 1)} aria-label="Increase"><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                      ) : <span />}
                      <Price value={i.unitPrice * i.quantity} />
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-3 border-t border-white/[0.07] p-4">
              {promo ? (
                <div className="flex items-center justify-between rounded-xl border border-emerald/30 bg-emerald/10 px-3 py-2 text-sm text-emerald">
                  <span className="inline-flex items-center gap-1.5"><Tag className="h-4 w-4" />{promo.code} · −{promo.discount_percent}%</span>
                  <button onClick={() => setPromo(null)} className="text-xs underline">Remove</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input className="input" placeholder="Promo or creator code" value={code} maxLength={24}
                    onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && apply()} />
                  <button className="btn-ghost" onClick={apply} disabled={checking || !code.trim()}>{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}</button>
                </div>
              )}
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-gray-400"><span>Subtotal</span><Price value={subtotal} size="sm" /></div>
                {discount > 0 && <div className="flex justify-between text-emerald"><span>Discount</span><span className="num">− {discount.toFixed(2)} TND</span></div>}
                <div className="flex items-center justify-between pt-1"><span className="font-semibold text-white">Total</span><Price value={total} size="lg" /></div>
              </div>
              <Link href="/cart" onClick={() => setCartOpen(false)} className="btn-primary w-full py-3.5 text-base font-extrabold">Checkout</Link>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
