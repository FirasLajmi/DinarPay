'use client';

import { useEffect, useState } from 'react';
import { Modal, CopyField } from '@/components/ui';
import { PaymentProofForm } from '@/components/PaymentProofForm';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { cn, PAYMENT_LABELS } from '@/lib/utils';
import type { PaymentMethod, StoreSettings } from '@/lib/types';

const METHODS: Exclude<PaymentMethod, 'wallet'>[] = ['d17', 'flouci', 'sobflous', 'bank'];

export function destinationFor(method: PaymentMethod, s: StoreSettings | null): { label: string; value: string | null } {
  switch (method) {
    case 'd17': return { label: 'D17 number', value: s?.d17_number ?? null };
    case 'flouci': return { label: 'Flouci ID', value: s?.flouci_id ?? null };
    case 'sobflous': return { label: 'Sobflous ID', value: s?.sobflous_id ?? null };
    default: return { label: 'Bank RIB', value: s?.bank_rib ?? null };
  }
}

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  useEffect(() => {
    supabaseBrowser().from('store_settings').select('*').eq('id', 1).maybeSingle().then(({ data }) => setSettings(data as StoreSettings));
  }, []);
  return settings;
}

export function TopupModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const sb = supabaseBrowser();
  const toast = useToast();
  const settings = useStoreSettings();
  const [method, setMethod] = useState<Exclude<PaymentMethod, 'wallet'>>('d17');
  const [amount, setAmount] = useState('50');
  const dest = destinationFor(method, settings);
  const amt = Number(amount);

  return (
    <Modal open={open} onClose={onClose} title="Top up your wallet">
      <div className="space-y-4">
        <div>
          <span className="label">Method</span>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.map((m) => (
              <button key={m} onClick={() => setMethod(m)}
                className={cn('rounded-lg border px-3 py-2 text-sm', method === m ? 'border-brand bg-brand/10 text-brand-soft' : 'border-line hover:bg-hover')}>
                {PAYMENT_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="amt">Amount (TND)</label>
          <input id="amt" type="number" min={10} max={5000} step="1" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2">
            {[20, 50, 100, 200, 500].map((v) => <button key={v} className="btn-ghost btn-sm" onClick={() => setAmount(String(v))}>{v}</button>)}
          </div>
        </div>
        <div className="space-y-2 rounded-lg border border-line bg-canvas p-3">
          <p className="text-xs text-zinc-400">1. Send <b className="text-zinc-100">{Number.isFinite(amt) ? amt.toFixed(2) : '—'} TND</b> to:</p>
          <CopyField label={dest.label} value={dest.value} />
          <p className="text-xs text-zinc-400">2. Enter the transaction reference and upload your screenshot.</p>
        </div>
        <PaymentProofForm
          submitLabel="Submit top-up for review"
          onSubmit={async ({ reference, proofPath }) => {
            const { error } = await sb.rpc('request_wallet_topup', { p_amount: amt, p_method: method, p_reference: reference, p_proof_path: proofPath });
            if (error) throw error;
            toast.success('Top-up submitted. We will credit your wallet after verification.');
            onDone();
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}
