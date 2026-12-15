'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useCart } from '@/lib/cart';
import { useToast } from '@/lib/toast';
import { cn, fmtTND } from '@/lib/utils';
import type { PublicStoreInfo } from '@/lib/types';

const PLATFORMS = ['Steam', 'Epic Games', 'Roblox', 'PayPal', 'Apple / Google Play', 'Other'];
const QUICK = [5, 10, 25, 50, 100, 250];

export default function CustomUsdPage() {
  const router = useRouter();
  const toast = useToast();
  const { addItem } = useCart();
  const [info, setInfo] = useState<PublicStoreInfo | null>(null);
  const [usd, setUsd] = useState('20');
  const [platform, setPlatform] = useState(PLATFORMS[0]);
  const [target, setTarget] = useState('');
  const [credentials, setCredentials] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    supabaseBrowser().rpc('public_store_info').then(({ data }) => setInfo(data as PublicStoreInfo));
  }, []);

  const amount = Number(usd);
  const amountOk = Number.isFinite(amount) && amount >= 1 && amount <= 500;
  const rate = info?.usd_to_tnd_rate ?? 0;
  const base = amountOk ? Math.round(amount * rate * 100) / 100 : 0;
  const fee = Math.round(base * ((info?.custom_fee_percent ?? 0) / 100) * 100) / 100;
  const total = base + fee;
  const targetOk = target.trim().length >= 3;

  function add(go: boolean) {
    setTouched(true);
    if (!amountOk) return toast.error('Amount must be between $1 and $500.');
    if (!targetOk) return toast.error('Tell us where the funds should go.');
    addItem({
      kind: 'custom', key: `custom|${crypto.randomUUID()}`, quantity: 1, baseTnd: base, feeTnd: fee, unitPrice: total,
      custom: { usd_amount: amount, platform, target: target.trim(), credentials: credentials.trim() || undefined },
    });
    toast.success('Custom USD request added to cart');
    if (go) router.push('/cart');
  }

  return (
    <div className="page">
      <h1 className="h1">Custom USD top-up</h1>
      <p className="mt-1 max-w-2xl text-sm text-zinc-400">Need dollars on any game, store or platform? Enter the amount and where it should go. We show the exact TND price before you pay.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="card space-y-5 p-4 md:p-5">
          <div>
            <label className="label" htmlFor="usd">Amount (USD)</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">$</span>
              <input id="usd" type="number" inputMode="decimal" min={1} max={500} step="0.5" className={cn('input pl-7 text-lg font-semibold', touched && !amountOk && 'border-crimson')} value={usd} onChange={(e) => setUsd(e.target.value)} />
            </div>
            <input type="range" min={1} max={500} value={amountOk ? amount : 1} onChange={(e) => setUsd(e.target.value)} className="mt-3 w-full accent-[#2B4C9B]" aria-label="Amount slider" />
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK.map((q) => <button key={q} className={cn('btn-ghost btn-sm', amount === q && 'border-brand text-brand-soft')} onClick={() => setUsd(String(q))}>${q}</button>)}
            </div>
          </div>
          <div>
            <span className="label">Target platform</span>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <button key={p} onClick={() => setPlatform(p)} className={cn('rounded-lg border px-3 py-2 text-sm', platform === p ? 'border-brand bg-brand/10 text-brand-soft' : 'border-line hover:bg-hover')}>{p}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="tgt">Platform link / account / email</label>
            <input id="tgt" className={cn('input', touched && !targetOk && 'border-crimson')} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Profile URL, username or email receiving the funds" maxLength={300} />
          </div>
          <div>
            <label className="label" htmlFor="cred">Account credentials (optional)</label>
            <textarea id="cred" className="input min-h-[72px]" value={credentials} onChange={(e) => setCredentials(e.target.value)} maxLength={500} placeholder="Only if the top-up requires a login. Prefer sharing them privately in your ticket." />
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-700"><ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />Visible only to you and Dinar Pay staff. Never share credentials for accounts you cannot afford to lose.</p>
          </div>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="card space-y-3 p-4">
            <h2 className="font-display font-bold">Price</h2>
            <Row label={`$${amountOk ? amount : 0} × ${rate ? rate.toFixed(2) : '—'} TND`} value={fmtTND(base)} />
            <Row label={`Service fee (${info?.custom_fee_percent ?? 0}%)`} value={fmtTND(fee)} />
            <div className="flex items-center justify-between border-t border-line pt-3">
              <span className="text-sm text-zinc-400">Total</span>
              <span className="font-display text-2xl font-extrabold text-brand-soft">{fmtTND(total)}</span>
            </div>
            <button className="btn-primary w-full" onClick={() => add(true)} disabled={!info}>Request top-up</button>
            <button className="btn-ghost w-full" onClick={() => add(false)} disabled={!info}>Add to cart &amp; keep shopping</button>
            <p className="text-xs text-zinc-500">Rate updates live with the store&apos;s USD→TND rate. A staff member completes your request in a private ticket.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between text-sm"><span className="text-zinc-400">{label}</span><span>{value}</span></div>;
}
