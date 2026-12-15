'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { CopyField, Price, Skeleton, StatusBadge } from '@/components/ui';
import { PaymentProofForm } from '@/components/PaymentProofForm';
import { destinationFor, useStoreSettings } from '@/components/TopupModal';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { useStoreInfo } from '@/lib/useStoreInfo';
import { fmtTND, ORDER_ITEM_COLS, PAYMENT_LABELS } from '@/lib/utils';
import type { Order } from '@/lib/types';

export function CheckoutView({ orderId }: { orderId: string }) {
  const showChat = useStoreInfo()?.show_tickets === true;
  const params = { orderId };
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const settings = useStoreSettings();
  const [order, setOrder] = useState<Order | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    const { data } = await sb.from('orders').select(`*, order_items(${ORDER_ITEM_COLS})`).eq('id', params.orderId).maybeSingle();
    if (!data) return setMissing(true);
    setOrder(data as unknown as Order);
  }, [sb, params.orderId]);

  useEffect(() => {
    load();
    const ch = sb.channel(`order-${params.orderId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${params.orderId}` }, load)
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, params.orderId, load]);

  if (missing) return <div className="mx-auto w-full max-w-7xl px-4 py-6"><p className="card p-6 text-center text-zinc-400">Order not found.</p></div>;
  if (!order) return <div className="mx-auto w-full max-w-7xl space-y-3 px-4 py-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /></div>;

  const dest = destinationFor(order.payment_method, settings);
  const items = order.order_items ?? [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-10 md:py-9">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">Order #{order.order_number}</h1>
        <StatusBadge status={order.status} />
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {order.status === 'pending_payment' && order.payment_method !== 'wallet' && (
            <div className="rounded-2xl border border-white/[0.06] bg-surface space-y-4 p-4 md:p-5">
              <h2 className="font-display font-bold">Pay with {PAYMENT_LABELS[order.payment_method]}</h2>
              <ol className="space-y-2 text-sm text-zinc-300">
                <li>1. Send exactly <b className="text-zinc-100">{fmtTND(order.total_tnd)}</b> to the account below.</li>
                <li>2. Keep the transaction reference shown in your app.</li>
                <li>3. Enter it here and upload a screenshot of the payment.</li>
              </ol>
              <CopyField label={dest.label} value={dest.value} />
              <CopyField label="Amount" value={Number(order.total_tnd).toFixed(2)} />
              <PaymentProofForm
                submitLabel="I have paid — submit for verification"
                excludeOrderId={order.id}
                onSubmit={async ({ reference, proofPath }) => {
                  const { error } = await sb.rpc('submit_payment_proof', { p_order_id: order.id, p_reference: reference, p_proof_path: proofPath });
                  if (error) throw error;
                  toast.success('Payment submitted. Staff will verify it shortly.');
                  await load();
                }}
              />
            </div>
          )}

          {order.status === 'verifying' && (
            <Banner tone="info" icon={<Clock className="h-6 w-6" />} title="Verifying your payment"
              text="We received your receipt. A staff member is checking it now — this page updates automatically." />
          )}
          {order.status === 'processing' && (
            <Banner tone="info" icon={<Clock className="h-6 w-6" />} title="Payment verified — processing"
              text="Your order is being fulfilled. We will update you on this page and on Discord." />
          )}
          {order.status === 'completed' && (
            <Banner tone="success" icon={<CheckCircle2 className="h-6 w-6" />} title="Order completed"
              text="Your items are ready. Open the Key Reveal Vault to see any keys." />
          )}
          {(order.status === 'rejected' || order.status === 'refunded') && (
            <Banner tone="error" icon={<XCircle className="h-6 w-6" />} title={order.status === 'rejected' ? 'Payment rejected' : 'Order refunded'}
              text={order.reject_reason ?? 'The amount was returned to your site wallet.'} />
          )}

          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/orders" className="btn-primary">My orders &amp; key vault</Link>
            {showChat && order.ticket_id && <Link href={`/dashboard/tickets/${order.ticket_id}`} className="btn-ghost">Open order chat</Link>}
          </div>
        </div>

        <aside className="h-fit space-y-3 rounded-2xl border border-white/[0.06] bg-surface p-4">
          <h2 className="font-display font-bold">Order summary</h2>
          {items.map((i) => (
            <div key={i.id} className="flex justify-between gap-3 text-sm">
              <span className="text-zinc-300">
                {i.custom_payload ? `Custom USD $${i.custom_payload.usd_amount}` : `${i.quantity}× ${i.product_variants?.products?.title ?? ''} — ${i.product_variants?.name ?? ''}`}
              </span>
              <span className="shrink-0">{fmtTND(Number(i.unit_price_tnd) * i.quantity)}</span>
            </div>
          ))}
          {Number(order.discount_tnd) > 0 && (
            <div className="flex justify-between text-sm text-emerald"><span>Discount {order.promo_code_text && `(${order.promo_code_text})`}</span><span>− {fmtTND(order.discount_tnd)}</span></div>
          )}
          <div className="flex justify-between border-t border-line pt-3"><span className="text-zinc-400">Total</span><Price value={order.total_tnd} size="lg" /></div>
          <p className="text-xs text-zinc-500">Paid via {PAYMENT_LABELS[order.payment_method]}{order.payment_reference ? ` · ref ${order.payment_reference}` : ''}</p>
        </aside>
      </div>
    </div>
  );
}

function Banner({ tone, icon, title, text }: { tone: 'info' | 'success' | 'error'; icon: React.ReactNode; title: string; text: string }) {
  const cls = { info: 'border-blurple/40 bg-blurple/10 text-brand', success: 'border-emerald/30 bg-emerald/10 text-emerald', error: 'border-crimson/30 bg-crimson/10 text-crimson' }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-xl border p-4 ${cls}`}>
      {icon}
      <div><p className="font-semibold">{title}</p><p className="mt-0.5 text-sm text-zinc-300">{text}</p></div>
    </div>
  );
}
