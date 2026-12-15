'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { fmtDateTime, fmtTND } from '@/lib/utils';

interface Stats {
  code: string; discount_percent: number; commission_percent: number; orders_completed: number; orders_pending: number; earned_tnd: number;
  recent: { reference: string; amount_tnd: number; created_at: string }[];
}

export default function ReferralsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  useEffect(() => { supabaseBrowser().rpc('my_referral_stats').then(({ data }) => setStats(data as Stats)); }, []);

  if (!stats) return <Skeleton className="h-64" />;
  const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/shop?ref=${stats.code}`;
  const copy = (what: 'link' | 'code') => { navigator.clipboard?.writeText(what === 'link' ? link : stats.code); setCopied(what); setTimeout(() => setCopied(null), 1500); };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Referrals</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Friends who use your code get <b className="text-zinc-100">{stats.discount_percent}% off</b>, and you earn <b className="text-zinc-100">{stats.commission_percent}% of the net profit</b> of each completed order — paid straight to your TND wallet.
        </p>
      </div>

      <div className="card space-y-4 p-5">
        <div>
          <span className="label">Your code</span>
          <div className="flex gap-2">
            <input readOnly className="input font-mono text-lg tracking-widest" value={stats.code} />
            <button className="btn-ghost" onClick={() => copy('code')}>{copied === 'code' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</button>
          </div>
        </div>
        <div>
          <span className="label">Your affiliate link</span>
          <div className="flex gap-2">
            <input readOnly className="input text-sm" value={link} />
            <button className="btn-primary" onClick={() => copy('link')}>{copied === 'link' ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}Copy</button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4"><p className="label">Earned</p><p className="font-display text-xl font-bold text-emerald">{fmtTND(stats.earned_tnd)}</p></div>
        <div className="card p-4"><p className="label">Completed</p><p className="font-display text-xl font-bold">{stats.orders_completed}</p></div>
        <div className="card p-4"><p className="label">In progress</p><p className="font-display text-xl font-bold">{stats.orders_pending}</p></div>
      </div>

      <div className="card">
        <h2 className="border-b border-line px-4 py-3 font-display font-bold">Commission history</h2>
        {stats.recent.length === 0 ? <p className="px-4 py-8 text-center text-sm text-zinc-400">No commissions yet. Share your link to start earning.</p> :
          stats.recent.map((r, i) => (
            <div key={i} className="flex items-center justify-between border-b border-line px-4 py-3 text-sm last:border-0">
              <div><p>{r.reference}</p><p className="text-xs text-zinc-500">{fmtDateTime(r.created_at)}</p></div>
              <span className="font-semibold text-emerald">+{fmtTND(r.amount_tnd)}</span>
            </div>
          ))}
      </div>
    </div>
  );
}
