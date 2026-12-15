'use client';

import { useMemo, useRef, useState } from 'react';
import { Check, Loader2, UploadCloud, X } from 'lucide-react';
import { Modal } from '@/components/ui';
import { compressImage } from '@/lib/image';
import { fileExt, validateImage } from '@/lib/storage';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { friendlyError } from '@/lib/utils';

type P = { id: string; title: string; slug: string };
type Row = { key: string; file: File; preview: string; productId: string; fit: 'cover' | 'logo'; state: 'ready' | 'busy' | 'done' | 'error'; note?: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

/** Best product for a file name such as "netflix-premium.png" (or "" when nothing fits). */
export function matchProduct(fileName: string, products: P[]): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  const f = norm(base);
  if (f.length < 3) return '';
  const ft = tokens(base);
  let best = '', bestScore = 0;
  for (const p of products) {
    const t = norm(p.title), s = norm(p.slug), pt = tokens(p.title);
    let score = 0;
    if (f === t || f === s) score = 4;
    else if (t.includes(f) || s.includes(f)) score = 3;
    else if (f.includes(s) || f.includes(t)) score = 2.5;
    else if (ft.length && ft.every((x) => pt.some((y) => y.includes(x) || x.includes(y)))) score = 2;
    else if (ft.some((x) => pt.includes(x))) score = 1;
    if (score > bestScore) { bestScore = score; best = p.id; }
  }
  return best;
}

async function guessFit(file: File): Promise<'cover' | 'logo'> {
  try {
    const bmp = await createImageBitmap(file);
    const ratio = bmp.width / bmp.height;
    bmp.close?.();
    return ratio >= 1.5 ? 'cover' : 'logo'; // wide pictures fill the card, squarer ones are shown whole
  } catch { return 'cover'; }
}

export function BulkImages({ open, onClose, products, onDone }: { open: boolean; onClose: () => void; products: P[]; onDone: () => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const sorted = useMemo(() => [...products].sort((a, b) => a.title.localeCompare(b.title)), [products]);

  async function add(files: FileList | File[]) {
    const next: Row[] = [];
    for (const file of Array.from(files)) {
      const bad = validateImage(file);
      if (bad) { toast.error(`${file.name}: ${bad}`); continue; }
      next.push({ key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`, file, preview: URL.createObjectURL(file),
        productId: matchProduct(file.name, products), fit: await guessFit(file), state: 'ready' });
    }
    setRows((r) => [...r, ...next]);
  }

  const patch = (key: string, p: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const todo = rows.filter((r) => r.productId && r.state !== 'done');

  async function apply() {
    setBusy(true);
    const sb = supabaseBrowser();
    let ok = 0;
    for (const r of todo) {
      patch(r.key, { state: 'busy', note: undefined });
      try {
        const small = await compressImage(r.file, 1600, 0.85);
        const path = `products/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${fileExt(small)}`;
        const up = await sb.storage.from('storefront-media').upload(path, small, { contentType: small.type, cacheControl: '31536000' });
        if (up.error) throw up.error;
        const url = sb.storage.from('storefront-media').getPublicUrl(path).data.publicUrl;
        let { error } = await sb.from('products').update({ image_url: url, image_fit: r.fit }).eq('id', r.productId);
        if (error?.message.includes('image_fit')) ({ error } = await sb.from('products').update({ image_url: url }).eq('id', r.productId));
        if (error) throw error;
        patch(r.key, { state: 'done' });
        ok += 1;
      } catch (e) {
        const m = friendlyError(e);
        patch(r.key, { state: 'error', note: m.includes('Bucket') || m.includes('bucket') ? 'Run 003_storefront_media.sql in Supabase first.' : m });
      }
    }
    setBusy(false);
    if (ok) { toast.success(`${ok} picture(s) saved`); onDone(); }
  }

  function close() { rows.forEach((r) => URL.revokeObjectURL(r.preview)); setRows([]); onClose(); }

  return (
    <Modal open={open} onClose={close} title="Bulk upload product pictures" wide>
      <div className="space-y-4">
        <div role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}
          className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-line bg-canvas px-4 py-8 text-center hover:border-brand">
          <UploadCloud className="h-6 w-6 text-brand" />
          <p className="text-sm font-semibold">Drop pictures here, or click to choose</p>
          <p className="text-xs text-zinc-500">PNG, JPG or WebP, up to 5 MB each. Name them like the product, for example <b>netflix.png</b>, and they match automatically.</p>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ''; }} />
        </div>

        {rows.length > 0 && (
          <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {rows.map((r) => (
              <li key={r.key} className="grid grid-cols-[64px_1fr] items-center gap-3 p-2.5 sm:grid-cols-[64px_1fr_1fr_150px_28px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.preview} alt="" className="h-12 w-16 rounded-lg border border-line bg-pill object-contain" />
                <p className="truncate text-xs text-zinc-400" title={r.file.name}>{r.file.name}</p>
                <select className="input !py-1.5 text-xs" value={r.productId} disabled={r.state === 'busy' || r.state === 'done'} onChange={(e) => patch(r.key, { productId: e.target.value })}>
                  <option value="">Skip (no product)</option>
                  {sorted.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
                <select className="input !py-1.5 text-xs" value={r.fit} disabled={r.state === 'busy' || r.state === 'done'} onChange={(e) => patch(r.key, { fit: e.target.value as 'cover' | 'logo' })}>
                  <option value="cover">Fill the card</option><option value="logo">Logo (whole)</option>
                </select>
                <span className="flex items-center justify-center">
                  {r.state === 'busy' && <Loader2 className="h-4 w-4 animate-spin text-brand" />}
                  {r.state === 'done' && <Check className="h-4 w-4 text-emerald" />}
                  {r.state === 'error' && <X className="h-4 w-4 text-crimson" aria-label={r.note} />}
                  {r.state === 'ready' && <button className="text-zinc-400 hover:text-crimson" aria-label="Remove" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}><X className="h-4 w-4" /></button>}
                </span>
                {r.state === 'error' && <p className="col-span-full text-xs text-crimson">{r.note}</p>}
                {!r.productId && r.state === 'ready' && <p className="col-span-full text-xs text-amber-700">No product matched. Choose one, or it will be skipped.</p>}
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-zinc-500">Only upload logos and artwork you have the right to use. An existing picture is replaced.</p>
          <button className="btn-primary shrink-0" disabled={busy || todo.length === 0} onClick={apply}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}Save {todo.length || ''} picture{todo.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
