'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import { Empty, Skeleton, StatusBadge } from '@/components/ui';
import { TopupModal } from '@/components/TopupModal';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { cn, fmtDateTime, fmtTND } from '@/lib/utils';
import type { WalletTx } from '@/lib/types';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'topup', label: 'Top-ups' },
  { key: 'purchase', label: 'Purchases' },
  { key: 'cashback', label: 'Cashback' },
  { key: 'affiliate_commission', label: 'Commissions' },
  { key: 'refund', label: 'Refunds' },
  { key: 'adjustment', label: 'Adjustments' },
];
const TYPE_LABEL: Record<string, string> = { topup: 'Top-up', purchase: 'Purchase', cashback: 'VIP cashback', affiliate_commission: 'Referral commission', refund: 'Refund', adjustment: 'Store adjustment' };

export default function WalletPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const { user, profile, refreshProfile } = useAuth();
  const [txs, setTxs] = useState<WalletTx[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const { data } = await sb.from('wallet_transactions').select('*').order('created_at', { ascending: false }).limit(200);
    setTxs((data as WalletTx[]) ?? []);
  }, [sb]);

  useEffect(() => {
    load();
    if (!user) return;
    const ch = sb.channel('my-wallet')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallet_transactions', filter: `user_id=eq.${user.id}` }, () => { load(); refreshProfile(); })
      .subscribe();
    return () => { sb.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sb, user, load]);

  const shown = (txs ?? []).filter((t) => filter === 'all' || t.type === filter);
  const cashback = (txs ?? []).filter((t) => t.type === 'cashback').reduce((n, t) => n + Number(t.amount_tnd), 0);

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="label">Wallet balance</p>
          <p className="font-display text-3xl font-extrabold">{fmtTND(profile?.wallet_balance_tnd ?? 0)}</p>
          <p className="mt-1 text-xs text-zinc-500">Total cashback earned: <span className="text-emerald">{fmtTND(cashback)}</span></p>
        </div>
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Top up with D17 / Flouci</button>
      </div>

      <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={cn('whitespace-nowrap rounded-full border px-3 py-1 text-xs', filter === f.key ? 'border-brand bg-brand/15 text-brand-soft' : 'border-line text-zinc-400 hover:bg-hover')}>{f.label}</button>
        ))}
      </div>

      <div className="card">
        {txs === null && <Skeleton className="m-4 h-20" />}
        {txs && shown.length === 0 && <Empty title="No transactions" text="Top up your wallet to pay instantly and earn VIP cashback." />}
        {shown.map((t) => {
          const pos = Number(t.amount_tnd) >= 0;
          return (
            <div key={t.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', pos ? 'bg-emerald/10 text-emerald' : 'bg-zinc-800 text-zinc-300')}>
                {pos ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{TYPE_LABEL[t.type]} {t.status !== 'completed' && <StatusBadge status={t.status} />}</p>
                <p className="truncate text-xs text-zinc-500">{t.reference} · {fmtDateTime(t.created_at)}</p>
              </div>
              <p className={cn('font-semibold', pos ? 'text-emerald' : 'text-zinc-200', t.status !== 'completed' && 'opacity-50')}>{pos ? '+' : ''}{fmtTND(t.amount_tnd)}</p>
            </div>
          );
        })}
      </div>
      <TopupModal open={open} onClose={() => setOpen(false)} onDone={() => { load(); refreshProfile(); }} />
    </div>
  );
}
