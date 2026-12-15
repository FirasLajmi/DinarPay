'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2 } from 'lucide-react';
import { Price } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import type { Order } from '@/lib/types';

const STEPS = [
  { key: 'pending_payment', label: 'Payment' },
  { key: 'verifying', label: 'Verifying' },
  { key: 'processing', label: 'Processing' },
  { key: 'completed', label: 'Delivered' },
];

/** Live tracker for orders in `verifying` or `processing`, updated through Supabase Realtime. */
export function ActiveOrderBar() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);

  const load = useCallback(async () => {
    if (!user) return setOrders([]);
    const { data } = await sb.from('orders').select('*').in('status', ['verifying', 'processing']).order('created_at', { ascending: false }).limit(3);
    setOrders((data as Order[]) ?? []);
  }, [sb, user]);

  useEffect(() => {
    load();
    if (!user) return;
    const ch = sb.channel(`active-orders-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, user, load]);

  if (orders.length === 0) return null;
  return (
    <div className="mb-5 space-y-3" aria-live="polite">
      {orders.map((o) => {
        const at = STEPS.findIndex((s) => s.key === o.status);
        return (
          <Link key={o.id} href={`/checkout/${o.id}`} className="block rounded-2xl border border-brand/30 bg-brand/[0.06] p-4 transition hover:bg-brand/10">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-bold text-white"><Loader2 className="h-4 w-4 animate-spin text-brand" />Order #{o.order_number} in progress</p>
              <Price value={o.total_tnd} size="sm" />
            </div>
            <ol className="mt-3 grid grid-cols-4 gap-2">
              {STEPS.map((s, i) => (
                <li key={s.key} className="min-w-0">
                  <div className={cn('h-1.5 rounded-full', i <= at ? 'bg-brand' : 'bg-white/10')} />
                  <p className={cn('mt-1.5 flex items-center gap-1 truncate text-[11px] font-medium', i <= at ? 'text-white' : 'text-zinc-500')}>
                    {i < at && <Check className="h-3 w-3 text-emerald" />}{s.label}
                  </p>
                </li>
              ))}
            </ol>
          </Link>
        );
      })}
    </div>
  );
}
