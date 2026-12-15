'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Check, ExternalLink, Loader2, X } from 'lucide-react';
import { Empty, Modal, Skeleton, StatusBadge } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { playChime, resolveStorageUrl } from '@/lib/storage';
import { cn, fmtDateTime, fmtTND, friendlyError, PAYMENT_LABELS } from '@/lib/utils';
import type { Order, OrderItem, WalletTx } from '@/lib/types';

type AdminOrder = Order & { profiles: { username: string | null; email: string | null; discord_username: string | null } | null };
type Flags = { exact: boolean; near: { source: string; number: number | null; reference: string }[] };
type TopupRow = WalletTx & { profiles: { username: string | null; email: string | null } | null };

const TABS = ['verifying', 'processing', 'pending_payment', 'completed', 'rejected', 'all', 'topups'] as const;
const COLS = 'id, order_id, variant_id, custom_payload, quantity, unit_price_tnd, target_account_info, fulfillment_status, revealed_at, product_variants(name, delivery_type, products(title, game_tag))';

function Orders() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const params = useSearchParams();
  const initial = (params.get('tab') as (typeof TABS)[number]) ?? (params.get('status') as (typeof TABS)[number]) ?? 'verifying';
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS.includes(initial) ? initial : 'verifying');
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [topups, setTopups] = useState<TopupRow[] | null>(null);
  const [flags, setFlags] = useState<Record<string, Flags>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [fulfil, setFulfil] = useState<AdminOrder | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reject, setReject] = useState<AdminOrder | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    let q = sb.from('orders').select(`*, profiles!orders_user_id_fkey(username, email, discord_username), order_items(${COLS})`).order('created_at', { ascending: false }).limit(60);
    if (tab !== 'all' && tab !== 'topups') q = q.eq('status', tab);
    const [o, t] = await Promise.all([
      tab === 'topups' ? Promise.resolve({ data: [] as unknown[] }) : q,
      tab === 'topups'
        ? sb.from('wallet_transactions').select('*, profiles!wallet_transactions_user_id_fkey(username, email)').eq('type', 'topup').order('created_at', { ascending: false }).limit(60)
        : Promise.resolve({ data: null }),
    ]);
    const list = ((o.data as unknown as AdminOrder[]) ?? []);
    setOrders(list);
    if (t.data) setTopups(t.data as unknown as TopupRow[]);
    // Duplicate / near-duplicate reference detection
    const entries = await Promise.all([
      ...list.filter((x) => x.payment_reference && ['verifying', 'processing', 'pending_payment'].includes(x.status))
        .map(async (x) => [x.id, (await sb.rpc('payment_reference_flags', { p_reference: x.payment_reference, p_exclude_order: x.id })).data as Flags] as const),
      ...((t.data as unknown as TopupRow[]) ?? []).filter((x) => x.payment_reference && x.status === 'pending')
        .map(async (x) => [x.id, (await sb.rpc('payment_reference_flags', { p_reference: x.payment_reference, p_exclude_order: null })).data as Flags] as const),
    ]);
    setFlags(Object.fromEntries(entries));
  }, [sb, tab]);

  useEffect(() => {
    setOrders(null);
    load();
    const ch = sb.channel('admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (p) => {
        if (p.eventType === 'UPDATE' && (p.new as Order).status === 'verifying') { playChime(); toast.info(`Order #${(p.new as Order).order_number} needs verification`); }
        load();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wallet_transactions' }, (p) => {
        if ((p.new as WalletTx).status === 'pending') { playChime(); toast.info('New wallet top-up to verify'); }
        load();
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sb, tab]);

  async function openReceipt(ref: string | null) {
    const url = await resolveStorageUrl(ref, 600);
    if (url) setLightbox(url); else toast.error('Receipt unavailable');
  }

  async function approve(o: AdminOrder) {
    setBusy(o.id);
    const deliveries = Object.entries(notes).filter(([id, n]) => n.trim() && (o.order_items ?? []).some((i) => i.id === id)).map(([item_id, note]) => ({ item_id, note }));
    const { data, error } = await sb.rpc('admin_fulfill_order', { p_order_id: o.id, p_manual_deliveries: deliveries, p_actor_id: user!.id });
    setBusy(null);
    if (error) return toast.error(friendlyError(error));
    toast.success(`Order #${o.order_number} → ${(data as { status: string }).status}`);
    setFulfil(null); setNotes({});
    load();
  }

  async function doReject() {
    if (!reject) return;
    setBusy(reject.id);
    const { error } = await sb.rpc('admin_reject_order', { p_order_id: reject.id, p_reason: reason, p_actor_id: user!.id });
    setBusy(null);
    if (error) return toast.error(friendlyError(error));
    toast.success(`Order #${reject.order_number} rejected`);
    setReject(null); setReason('');
    load();
  }

  async function refund(o: AdminOrder) {
    if (!confirm(`Refund ${fmtTND(o.total_tnd)} to the customer's wallet?`)) return;
    const { error } = await sb.rpc('admin_refund_order', { p_order_id: o.id, p_actor_id: user!.id });
    if (error) return toast.error(friendlyError(error));
    toast.success('Refunded to wallet');
    load();
  }

  async function reviewTopup(t: TopupRow, approveIt: boolean) {
    setBusy(t.id);
    const { error } = await sb.rpc('admin_review_topup', { p_tx_id: t.id, p_approve: approveIt, p_actor_id: user!.id });
    setBusy(null);
    if (error) return toast.error(friendlyError(error));
    toast.success(approveIt ? `${fmtTND(t.amount_tnd)} credited` : 'Top-up rejected');
    load();
  }

  const needsNote = (i: OrderItem) => i.fulfillment_status === 'pending' && (i.variant_id === null || i.product_variants?.delivery_type === 'manual_topup');

  return (
    <div className="space-y-4">
      <h1 className="h1">Orders</h1>
      <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn('whitespace-nowrap rounded-full border px-3 py-1 text-xs capitalize', tab === t ? 'border-brand bg-brand/15 text-brand-soft' : 'border-line text-zinc-400 hover:bg-hover')}>
            {t === 'topups' ? 'Wallet top-ups' : t.replace('_', ' ')}
          </button>
        ))}
      </div>

      {tab !== 'topups' && orders === null && [0, 1].map((i) => <Skeleton key={i} className="h-44" />)}
      {tab !== 'topups' && orders?.length === 0 && <Empty title="Nothing here" text="No orders in this state." />}
      {tab !== 'topups' && orders?.map((o) => {
        const f = flags[o.id];
        const dup = f?.exact || (f?.near?.length ?? 0) > 0;
        return (
          <article key={o.id} id={`order-${o.id}`} className={cn('card p-4', dup && 'border-crimson/60')}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-display font-bold">Order #{o.order_number} <StatusBadge status={o.status} /></p>
                <p className="text-xs text-zinc-500">{o.profiles?.username} · {o.profiles?.email}{o.profiles?.discord_username && ` · ${o.profiles.discord_username}`} · {fmtDateTime(o.created_at)}</p>
              </div>
              <div className="text-right"><p className="font-display text-lg font-bold">{fmtTND(o.total_tnd)}</p><p className="text-xs text-zinc-500">{PAYMENT_LABELS[o.payment_method]}{isAdmin && ` · profit ${fmtTND(o.profit_tnd)}`}</p></div>
            </div>

            {o.payment_reference && (
              <div className={cn('mt-3 rounded-lg border px-3 py-2 text-sm', dup ? 'border-crimson/50 bg-crimson/10' : 'border-line bg-canvas')}>
                <span className="text-zinc-400">Reference: </span><code className="font-mono">{o.payment_reference}</code>
                {dup && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-crimson"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Possible duplicate: {f.near.map((n) => `${n.source === 'order' ? `Order #${n.number}` : 'Top-up'} (${n.reference})`).join(', ') || 'exact match found'}</p>
                )}
              </div>
            )}

            <ul className="mt-3 space-y-1 text-sm">
              {(o.order_items ?? []).map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-2">
                  <span>{i.custom_payload ? `Custom USD $${i.custom_payload.usd_amount} → ${i.custom_payload.platform}` : `${i.quantity}× ${i.product_variants?.products?.title} — ${i.product_variants?.name}`}
                    <span className="ml-2 text-xs text-zinc-500">{[i.target_account_info?.riot_id, i.target_account_info?.region, i.target_account_info?.target, i.custom_payload?.target, i.target_account_info?.credentials && `🔑 ${i.target_account_info.credentials}`].filter(Boolean).join(' · ')}</span></span>
                  <span className={cn('text-xs', i.fulfillment_status === 'delivered' ? 'text-emerald' : 'text-amber-300')}>{i.fulfillment_status}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex flex-wrap gap-2">
              {o.payment_proof_url && <button className="btn-ghost btn-sm" onClick={() => openReceipt(o.payment_proof_url)}><ExternalLink className="h-3.5 w-3.5" />Receipt</button>}
              {['verifying', 'processing'].includes(o.status) && <button className="btn-success btn-sm" onClick={() => setFulfil(o)}><Check className="h-3.5 w-3.5" />{o.status === 'verifying' ? 'Approve & Fulfill' : 'Deliver'}</button>}
              {['verifying', 'pending_payment'].includes(o.status) && <button className="btn-danger btn-sm" onClick={() => setReject(o)}><X className="h-3.5 w-3.5" />Reject</button>}
              {isAdmin && o.status === 'processing' && <button className="btn-ghost btn-sm" onClick={() => refund(o)}>Refund to wallet</button>}
              {o.ticket_id && <a href={`/admin/tickets?id=${o.ticket_id}`} className="btn-ghost btn-sm">Ticket</a>}
            </div>
          </article>
        );
      })}

      {tab === 'topups' && topups === null && <Skeleton className="h-40" />}
      {tab === 'topups' && topups?.length === 0 && <Empty title="No top-ups" />}
      {tab === 'topups' && topups?.map((t) => {
        const f = flags[t.id]; const dup = f?.exact || (f?.near?.length ?? 0) > 0;
        return (
          <article key={t.id} className={cn('card p-4', dup && 'border-crimson/60')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="font-semibold">{t.profiles?.username} <StatusBadge status={t.status} /></p><p className="text-xs text-zinc-500">{t.profiles?.email} · {PAYMENT_LABELS[t.payment_method ?? '']} · {fmtDateTime(t.created_at)}</p></div>
              <p className="font-display text-lg font-bold">{fmtTND(t.amount_tnd)}</p>
            </div>
            <p className="mt-2 text-sm"><span className="text-zinc-400">Reference:</span> <code className="font-mono">{t.payment_reference}</code></p>
            {dup && <p className="mt-1 flex items-center gap-1.5 text-xs text-crimson"><AlertTriangle className="h-3.5 w-3.5" />Possible duplicate: {f.near.map((n) => n.reference).join(', ')}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-ghost btn-sm" onClick={() => openReceipt(t.proof_url)}><ExternalLink className="h-3.5 w-3.5" />Receipt</button>
              {t.status === 'pending' && <>
                <button className="btn-success btn-sm" disabled={busy === t.id} onClick={() => reviewTopup(t, true)}>{busy === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}Approve &amp; credit</button>
                <button className="btn-danger btn-sm" disabled={busy === t.id} onClick={() => reviewTopup(t, false)}><X className="h-3.5 w-3.5" />Reject</button>
              </>}
            </div>
          </article>
        );
      })}

      <Modal open={!!lightbox} onClose={() => setLightbox(null)} title="Payment receipt" wide>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {lightbox && <img src={lightbox} alt="Payment receipt" className="mx-auto max-h-[70vh] rounded-lg" />}
      </Modal>

      <Modal open={!!fulfil} onClose={() => setFulfil(null)} title={`Fulfill order #${fulfil?.order_number}`} wide>
        {fulfil && (
          <div className="space-y-4">
            <p className="text-sm text-zinc-400">Instant-key items are assigned automatically from stock. For manual top-ups, write the delivery confirmation the customer will see (leave empty to only verify the payment).</p>
            {(fulfil.order_items ?? []).map((i) => (
              <div key={i.id} className="rounded-lg border border-line p-3">
                <p className="text-sm font-medium">{i.custom_payload ? `Custom USD $${i.custom_payload.usd_amount}` : `${i.product_variants?.products?.title} — ${i.product_variants?.name}`}</p>
                {needsNote(i) ? (
                  <textarea className="input mt-2 min-h-[64px]" placeholder="e.g. 1000 VP sent to Player#EUW at 21:04" value={notes[i.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [i.id]: e.target.value }))} />
                ) : <p className="mt-1 text-xs text-discord">{i.fulfillment_status === 'delivered' ? 'Already delivered' : '⚡ Key will be assigned automatically'}</p>}
              </div>
            ))}
            <button className="btn-success w-full" onClick={() => approve(fulfil)} disabled={busy === fulfil.id}>{busy === fulfil.id && <Loader2 className="h-4 w-4 animate-spin" />}Confirm</button>
          </div>
        )}
      </Modal>

      <Modal open={!!reject} onClose={() => setReject(null)} title={`Reject order #${reject?.order_number}`}>
        <div className="space-y-3">
          <textarea className="input min-h-[90px]" placeholder="Reason shown to the customer" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          <button className="btn-danger w-full" onClick={doReject} disabled={busy === reject?.id}>Reject payment</button>
        </div>
      </Modal>
    </div>
  );
}

export default function AdminOrdersPage() {
  return <Suspense><Orders /></Suspense>;
}
