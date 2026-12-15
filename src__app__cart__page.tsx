'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, ShoppingCart, Tag, Trash2, Wallet } from 'lucide-react';
import { Empty } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useToast } from '@/lib/toast';
import { cn, fmtTND, friendlyError, PAYMENT_LABELS } from '@/lib/utils';
import type { CartItem, PaymentMethod } from '@/lib/types';

const METHODS: PaymentMethod[] = ['wallet', 'd17', 'flouci', 'sobflous', 'bank'];

function toPayload(items: CartItem[]) {
  return items.map((i) =>
    i.kind === 'custom'
      ? { custom: { usd_amount: i.custom.usd_amount, platform: i.custom.platform, target: i.custom.target, credentials: i.custom.credentials ?? null } }
      : { variant_id: i.variantId, quantity: i.quantity, target: i.target });
}

export default function CartPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const router = useRouter();
  const toast = useToast();
  const { user, profile, loading } = useAuth();
  const { items, subtotal, promo, setPromo, setQuantity, removeItem, clear, hydrated } = useCart();
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('d17');
  const [placing, setPlacing] = useState(false);

  const discount = promo ? Math.round(subtotal * promo.discount_percent) / 100 : 0;
  const total = subtotal - discount;
  const balance = Number(profile?.wallet_balance_tnd ?? 0);
  const walletOk = balance >= total;

  async function applyCode(raw: string, silent = false) {
    const c = raw.trim();
    if (!c) return;
    if (!user) return silent ? undefined : toast.info('Sign in to apply a code.');
    setChecking(true);
    const { data, error } = await sb.rpc('check_promo_code', { p_code: c });
    setChecking(false);
    const res = data as { valid: boolean; code?: string; discount_percent?: number; error?: string } | null;
    if (error || !res?.valid) {
      if (!silent) toast.error(friendlyError(error ?? res?.error ?? 'PROMO_INVALID'));
      return;
    }
    setPromo({ code: res.code!, discount_percent: Number(res.discount_percent) });
    setCode('');
    if (!silent) toast.success(`Code ${res.code} applied: −${res.discount_percent}%`);
  }

  // Auto-apply a creator / referral code captured from a shared link
  useEffect(() => {
    if (!user || promo || !hydrated) return;
    const ref = localStorage.getItem('dinarpay.ref');
    if (ref) applyCode(ref, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, hydrated]);

  useEffect(() => { if (method === 'wallet' && !walletOk && user) setMethod('d17'); }, [walletOk, method, user]);

  async function placeOrder() {
    if (!user) return router.push('/auth?next=/cart');
    setPlacing(true);
    try {
      const payload = toPayload(items);
      if (method === 'wallet') {
        const { data, error } = await sb.rpc('checkout_cart_with_wallet', { p_user_id: user.id, p_items: payload, p_promo_code: promo?.code ?? null });
        if (error) throw error;
        clear();
        toast.success('Paid with wallet!');
        router.push(`/checkout/${(data as { order_id: string }).order_id}`);
      } else {
        const { data, error } = await sb.rpc('create_pending_order', { p_items: payload, p_promo_code: promo?.code ?? null, p_payment_method: method });
        if (error) throw error;
        clear();
        router.push(`/checkout/${(data as { order_id: string }).order_id}`);
      }
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setPlacing(false);
    }
  }

  if (hydrated && items.length === 0) {
    return (
      <div className="page"><Empty icon={<ShoppingCart className="h-8 w-8" />} title="Your cart is empty" text="Add a game top-up, gift card or custom USD request to get started."
        action={<Link href="/shop" className="btn-primary mt-2">Browse the shop</Link>} /></div>
    );
  }

  return (
    <div className="page">
      <h1 className="h1">Cart</h1>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {items.map((i) => (
            <div key={i.key} className="card flex items-start gap-3 p-4">
              <div className="min-w-0 flex-1">
                {i.kind === 'variant' ? (
                  <>
                    <Link href={`/product/${i.productSlug}`} className="font-semibold hover:text-brand-soft">{i.productTitle}</Link>
                    <p className="text-sm text-zinc-400">{i.variantName}</p>
                    <p className="mt-1 break-all text-xs text-zinc-500">
                      {[i.target.riot_id, i.target.region, i.target.target, i.target.email].filter(Boolean).join(' · ') || 'No account details'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">Custom USD · ${i.custom.usd_amount}</p>
                    <p className="text-sm text-zinc-400">{i.custom.platform}</p>
                    <p className="mt-1 break-all text-xs text-zinc-500">{i.custom.target}</p>
                    <p className="mt-1 text-xs text-zinc-500">{fmtTND(i.baseTnd)} + {fmtTND(i.feeTnd)} fee</p>
                  </>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <p className="font-semibold">{fmtTND(i.unitPrice * i.quantity)}</p>
                {i.kind === 'variant' && (
                  <div className="flex items-center gap-1.5">
                    <button className="btn-ghost btn-sm" onClick={() => setQuantity(i.key, i.quantity - 1)} aria-label="Decrease">−</button>
                    <span className="w-5 text-center text-sm">{i.quantity}</span>
                    <button className="btn-ghost btn-sm" onClick={() => setQuantity(i.key, i.quantity + 1)} aria-label="Increase">+</button>
                  </div>
                )}
                <button className="text-xs text-crimson hover:underline" onClick={() => removeItem(i.key)}><Trash2 className="mr-1 inline h-3 w-3" />Remove</button>
              </div>
            </div>
          ))}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="card space-y-3 p-4">
            <h2 className="font-display font-bold">Promo / creator code</h2>
            {promo ? (
              <div className="flex items-center justify-between rounded-lg border border-emerald/30 bg-emerald/10 px-3 py-2 text-sm text-emerald">
                <span><Tag className="mr-1.5 inline h-3.5 w-3.5" />{promo.code} · −{promo.discount_percent}%</span>
                <button className="text-xs underline" onClick={() => setPromo(null)}>Remove</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input className="input uppercase" placeholder="CODE" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyCode(code)} maxLength={24} />
                <button className="btn-ghost" onClick={() => applyCode(code)} disabled={checking || !code.trim()}>{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}</button>
              </div>
            )}
          </div>

          <div className="card space-y-3 p-4">
            <h2 className="font-display font-bold">Payment method</h2>
            <div className="grid grid-cols-1 gap-2">
              {METHODS.map((m) => {
                const disabled = m === 'wallet' && (!user || !walletOk);
                return (
                  <button key={m} disabled={disabled} onClick={() => setMethod(m)}
                    className={cn('flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50',
                      method === m ? 'border-brand bg-brand/10' : 'border-line hover:bg-hover')}>
                    <span className="flex items-center gap-2">{m === 'wallet' && <Wallet className="h-4 w-4 text-brand-soft" />}{PAYMENT_LABELS[m]}</span>
                    {m === 'wallet' && user && (
                      <span className="text-xs text-zinc-400">{walletOk ? `Balance ${fmtTND(balance)}` : <Link href="/dashboard/wallet" className="text-brand-soft underline">Top up</Link>}</span>
                    )}
                    {m === 'wallet' && <span className="badge border-discord/40 bg-discord/10 text-discord">Instant</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card space-y-2 p-4">
            <Line label="Subtotal" value={fmtTND(subtotal)} />
            {discount > 0 && <Line label={`Discount (${promo?.discount_percent}%)`} value={`− ${fmtTND(discount)}`} accent />}
            <div className="flex items-center justify-between border-t border-line pt-3">
              <span className="text-sm text-zinc-400">Total</span>
              <span className="font-display text-2xl font-extrabold">{fmtTND(total)}</span>
            </div>
            <button className="btn-primary mt-2 w-full py-3" onClick={placeOrder} disabled={placing || loading || items.length === 0}>
              {placing && <Loader2 className="h-4 w-4 animate-spin" />}
              {!user ? 'Sign in to checkout' : method === 'wallet' ? 'Pay with wallet' : 'Continue to payment'}
            </button>
            <p className="text-center text-xs text-zinc-500">Final prices are re-checked by the server when you place the order.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Line({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return <div className="flex items-center justify-between text-sm"><span className="text-zinc-400">{label}</span><span className={accent ? 'text-emerald' : ''}>{value}</span></div>;
}
