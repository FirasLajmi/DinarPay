'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Link2, Plus, Wallet } from 'lucide-react';
import { Skeleton, StatusBadge, VipBadge } from '@/components/ui';
import { TopupModal } from '@/components/TopupModal';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useStoreInfo } from '@/lib/useStoreInfo';
import { fmtDateTime, fmtTND, vipProgress, VIP_TIERS } from '@/lib/utils';
import type { Order } from '@/lib/types';

export default function DashboardHome() {
  const { profile, refreshProfile } = useAuth();
  const storeInfo = useStoreInfo();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [openTickets, setOpenTickets] = useState(0);
  const [topup, setTopup] = useState(false);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [o, t] = await Promise.all([
      sb.from('orders').select('*').order('created_at', { ascending: false }).limit(4),
      sb.from('tickets').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    ]);
    setOrders((o.data as Order[]) ?? []);
    setOpenTickets(t.count ?? 0);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!profile) return <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-44" /><Skeleton className="h-44" /></div>;
  const vip = vipProgress(Number(profile.total_spent_tnd));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Hi, {profile.username ?? 'gamer'} 👋</h1>
        <p className="mt-1 text-sm text-zinc-400">{profile.email}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="label !mb-0 flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5" />TND wallet</span>
            <button className="btn-primary btn-sm" onClick={() => setTopup(true)}><Plus className="h-3.5 w-3.5" />Top up</button>
          </div>
          <p className="mt-3 font-display text-3xl font-extrabold">{fmtTND(profile.wallet_balance_tnd)}</p>
          <Link href="/dashboard/wallet" className="mt-2 inline-block text-xs text-brand-soft hover:underline">View ledger &amp; cashback history →</Link>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="label !mb-0">VIP tier</span>
            <VipBadge tier={profile.vip_tier} />
          </div>
          <p className="mt-3 text-sm text-zinc-300">
            {vip.current.cashback}% cashback on every order
            {vip.next && <> · <b>{fmtTND(vip.remaining)}</b> to <b>{vip.next.name}</b> ({vip.next.cashback}%)</>}
          </p>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-hover" role="progressbar" aria-valuenow={Math.round(vip.pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${vip.pct}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-zinc-500">
            {VIP_TIERS.map((t) => <span key={t.name}>{t.name} · {t.min}</span>)}
          </div>
        </div>
      </div>

      <div className={storeInfo?.show_tickets === true ? 'grid gap-4 md:grid-cols-3' : 'grid gap-4 md:grid-cols-2'}>
        <div className="card p-4">
          <p className="label">Discord</p>
          {profile.discord_id ? (
            <p className="flex items-center gap-2 text-sm"><span className="h-2 w-2 rounded-full bg-discord" />Linked as <b>{profile.discord_username}</b></p>
          ) : (
            <Link href="/dashboard/connections" className="btn-ghost btn-sm"><Link2 className="h-3.5 w-3.5" />Link Discord</Link>
          )}
        </div>
        {storeInfo?.show_tickets === true && <div className="card p-4"><p className="label">Open tickets</p><Link href="/dashboard/tickets" className="font-display text-2xl font-bold hover:text-brand-soft">{openTickets}</Link></div>}
        <div className="card p-4"><p className="label">Total spent</p><p className="font-display text-2xl font-bold">{fmtTND(profile.total_spent_tnd)}</p></div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-display font-bold">Recent orders</h2>
          <Link href="/dashboard/orders" className="text-xs text-brand-soft hover:underline">All orders</Link>
        </div>
        {orders === null ? <Skeleton className="m-4 h-16" /> : orders.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-zinc-400">No orders yet. <Link href="/shop" className="text-brand-soft underline">Visit the shop</Link></p>
        ) : orders.map((o) => (
          <Link key={o.id} href={`/checkout/${o.id}`} className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-hover">
            <div><p className="text-sm font-semibold">Order #{o.order_number}</p><p className="text-xs text-zinc-500">{fmtDateTime(o.created_at)}</p></div>
            <div className="flex items-center gap-3"><span className="text-sm">{fmtTND(o.total_tnd)}</span><StatusBadge status={o.status} /></div>
          </Link>
        ))}
      </div>

      <TopupModal open={topup} onClose={() => setTopup(false)} onDone={() => { refreshProfile(); load(); }} />
    </div>
  );
}
