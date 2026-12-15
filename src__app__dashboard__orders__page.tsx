'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Eye, EyeOff, KeyRound, MessageSquare, Package } from 'lucide-react';
import { Empty, Skeleton, StatusBadge } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useStoreInfo } from '@/lib/useStoreInfo';
import { useToast } from '@/lib/toast';
import { cn, fmtDateTime, fmtTND, friendlyError, ORDER_ITEM_COLS, PAYMENT_LABELS } from '@/lib/utils';
import type { Order, OrderItem } from '@/lib/types';

const STEPS = [
  { key: 'pending_payment', label: 'Placed' },
  { key: 'verifying', label: 'Verifying' },
  { key: 'processing', label: 'Processing' },
  { key: 'completed', label: 'Delivered' },
];

function Timeline({ status }: { status: string }) {
  if (status === 'rejected' || status === 'refunded') return <StatusBadge status={status} />;
  const idx = STEPS.findIndex((s) => s.key === status);
  return (
    <ol className="flex items-center gap-1 text-[11px]">
      {STEPS.map((s, i) => (
        <li key={s.key} className="flex flex-1 items-center gap-1">
          <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px]',
            i < idx || status === 'completed' ? 'border-emerald bg-emerald text-canvas' : i === idx ? 'border-brand bg-brand/20 text-brand-soft' : 'border-line text-zinc-600')}>
            {i < idx || status === 'completed' ? <Check className="h-3 w-3" /> : i + 1}
          </span>
          <span className={cn('hidden sm:inline', i <= idx ? 'text-zinc-200' : 'text-zinc-600')}>{s.label}</span>
          {i < STEPS.length - 1 && <span className={cn('h-px flex-1', i < idx ? 'bg-emerald' : 'bg-line')} />}
        </li>
      ))}
    </ol>
  );
}

/** One-click Key Reveal Vault: the code only exists server-side until reveal_order_key() releases it (and audits it). */
function VaultItem({ item, onRevealed }: { item: OrderItem; onRevealed: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const title = item.custom_payload ? `Custom USD $${item.custom_payload.usd_amount}` : `${item.product_variants?.products?.title ?? ''} — ${item.product_variants?.name ?? ''}`;
  const delivered = item.fulfillment_status === 'delivered';
  useEffect(() => () => clearTimeout(timer.current), []);

  async function reveal() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc('reveal_order_key', { p_order_item_id: item.id });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    setCode(data as string);
    onRevealed();
    timer.current = setTimeout(() => setCode(null), 30_000);   // auto-hide after 30s
  }

  return (
    <div className="rounded-lg border border-line bg-canvas p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{item.quantity > 1 && `${item.quantity}× `}{title}</p>
          <p className="text-xs text-zinc-500">{fmtTND(item.unit_price_tnd)}{item.target_account_info?.riot_id && ` · ${item.target_account_info.riot_id}`}{item.target_account_info?.region && ` (${item.target_account_info.region})`}</p>
        </div>
        {delivered ? (
          code ? (
            <button className="btn-ghost btn-sm" onClick={() => setCode(null)}><EyeOff className="h-3.5 w-3.5" />Hide</button>
          ) : (
            <button className="btn-success btn-sm" onClick={reveal} disabled={busy}><Eye className="h-3.5 w-3.5" />{item.revealed_at ? 'Reveal again' : 'Reveal'}</button>
          )
        ) : <span className="badge border-amber-500/30 bg-amber-500/10 text-amber-700">Pending</span>}
      </div>
      {code && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald/30 bg-emerald/5 px-3 py-2">
          <code className="min-w-0 flex-1 select-all break-all font-mono text-sm text-emerald">{code}</code>
          <button className="btn-ghost btn-sm shrink-0" onClick={() => { navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  const showChat = useStoreInfo()?.show_tickets === true;
  const sb = useMemo(() => supabaseBrowser(), []);
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[] | null>(null);

  const load = useCallback(async () => {
    const { data } = await sb.from('orders').select(`*, order_items(${ORDER_ITEM_COLS})`).order('created_at', { ascending: false }).limit(50);
    setOrders((data as unknown as Order[]) ?? []);
  }, [sb]);

  useEffect(() => {
    load();
    if (!user) return;
    const ch = sb.channel('my-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${user.id}` }, load)
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, user, load]);

  return (
    <div className="space-y-4">
      <h1 className="h1">Orders &amp; Key Vault</h1>
      {orders === null && [0, 1].map((i) => <Skeleton key={i} className="h-40" />)}
      {orders?.length === 0 && <Empty icon={<Package className="h-8 w-8" />} title="No orders yet" action={<Link href="/shop" className="btn-primary mt-2">Start shopping</Link>} />}
      {orders?.map((o) => (
        <article key={o.id} className="card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Link href={`/checkout/${o.id}`} className="font-display font-bold hover:text-brand-soft">Order #{o.order_number}</Link>
              <p className="text-xs text-zinc-500">{fmtDateTime(o.created_at)} · {PAYMENT_LABELS[o.payment_method]} · {fmtTND(o.total_tnd)}</p>
            </div>
            {o.status === 'pending_payment' && <Link href={`/checkout/${o.id}`} className="btn-primary btn-sm">Complete payment</Link>}
            {showChat && o.ticket_id && <Link href={`/dashboard/tickets/${o.ticket_id}`} className="btn-ghost btn-sm"><MessageSquare className="h-3.5 w-3.5" />Chat</Link>}
          </div>
          <div className="mt-4"><Timeline status={o.status} /></div>
          {o.status === 'rejected' && o.reject_reason && <p className="mt-3 text-sm text-crimson">Reason: {o.reject_reason}</p>}
          {['processing', 'completed'].includes(o.status) && (
            <div className="mt-4 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-zinc-400"><KeyRound className="h-3.5 w-3.5" />Key vault</p>
              {(o.order_items ?? []).map((i) => <VaultItem key={i.id} item={i} onRevealed={load} />)}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
