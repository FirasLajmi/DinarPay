'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, UploadCloud } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { fileExt, validateImage } from '@/lib/storage';
import { compressImage } from '@/lib/image';
import { friendlyError } from '@/lib/utils';

/** Transaction reference (live duplicate check) + screenshot upload. Used by checkout and wallet top-up. */
export function PaymentProofForm({ submitLabel, excludeOrderId, extra, onSubmit }: {
  submitLabel: string;
  excludeOrderId?: string;
  extra?: React.ReactNode;
  onSubmit: (args: { reference: string; proofPath: string }) => Promise<void>;
}) {
  const sb = supabaseBrowser();
  const { user } = useAuth();
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dup, setDup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Debounced duplicate-reference check (exact duplicates are blocked server-side too)
  useEffect(() => {
    setDup(false);
    if (reference.trim().length < 4) return;
    const t = setTimeout(async () => {
      const { data } = await sb.rpc('payment_reference_flags', { p_reference: reference.trim(), p_exclude_order: excludeOrderId ?? null });
      setDup(Boolean((data as { exact?: boolean })?.exact));
    }, 400);
    return () => clearTimeout(t);
  }, [reference, excludeOrderId, sb]);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit() {
    setError(null);
    if (!user) return;
    if (reference.trim().length < 4) return setError('Enter the transaction reference from your payment receipt.');
    if (!file) return setError('Upload a screenshot of your payment.');
    const bad = validateImage(file);
    if (bad) return setError(bad);
    if (dup) return setError(friendlyError('DUPLICATE_REFERENCE'));
    setBusy(true);
    try {
      const small = await compressImage(file); // max 1200px, WebP/JPEG: saves mobile data
      const path = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${fileExt(small)}`;
      const { error: upErr } = await sb.storage.from('payment-receipts').upload(path, small, { contentType: small.type });
      if (upErr) throw upErr;
      await onSubmit({ reference: reference.trim(), proofPath: path });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {extra}
      <div>
        <label className="label" htmlFor="ref">Transaction reference</label>
        <input id="ref" className="input font-mono" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. D17-20481937" maxLength={60} />
        {dup && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-crimson"><AlertTriangle className="h-3.5 w-3.5" />This reference was already used on another payment.</p>
        )}
      </div>
      <div>
        <span className="label">Payment screenshot</span>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button type="button" onClick={() => input.current?.click()}
          className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-white/15 bg-canvas px-4 py-6 text-sm text-zinc-400 transition hover:border-brand hover:text-zinc-200">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Receipt preview" className="max-h-56 rounded-lg" />
          ) : (
            <><UploadCloud className="h-6 w-6" />Tap to upload a screenshot (auto-compressed)</>
          )}
        </button>
      </div>
      {error && <p role="alert" className="rounded-lg border border-crimson/30 bg-crimson/10 px-3 py-2 text-sm text-crimson">{error}</p>}
      <button className="btn-primary w-full" onClick={submit} disabled={busy || dup}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}{submitLabel}
      </button>
    </div>
  );
}
