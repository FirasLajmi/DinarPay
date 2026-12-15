'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { compressImage } from '@/lib/image';
import { fileExt, validateImage } from '@/lib/storage';
import { friendlyError } from '@/lib/utils';

/** Uploads an image (compressed in the browser) to the public storefront-media bucket and returns its URL. */
export function ImageUpload({ value, onChange, folder, label = 'Image' }: { value: string; onChange: (url: string) => void; folder: 'products' | 'hero' | 'discord'; label?: string }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    const bad = validateImage(file);
    if (bad) return toast.error(bad);
    setBusy(true);
    try {
      const small = await compressImage(file, 1600, 0.85);
      const path = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${fileExt(small)}`;
      const sb = supabaseBrowser();
      const { error } = await sb.storage.from('storefront-media').upload(path, small, { contentType: small.type, cacheControl: '31536000' });
      if (error) throw error;
      onChange(sb.storage.from('storefront-media').getPublicUrl(path).data.publicUrl);
    } catch (e) {
      const msg = friendlyError(e);
      toast.error(/bucket not found/i.test(msg) ? 'Run 003_storefront_media.sql in Supabase first.' : msg);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        <div className="relative flex aspect-[16/10] w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-canvas text-zinc-500">
          {value
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={value} alt="" className="h-full w-full object-cover" />
            : <ImagePlus className="h-6 w-6" />}
          {busy && <div className="absolute inset-0 flex items-center justify-center bg-canvas/70"><Loader2 className="h-5 w-5 animate-spin" /></div>}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost btn-sm" onClick={() => input.current?.click()} disabled={busy}>{value ? 'Replace image' : 'Upload image'}</button>
            {value && <button type="button" className="btn-ghost btn-sm" onClick={() => onChange('')}><X className="h-3.5 w-3.5" />Remove</button>}
          </div>
          <input className="input" placeholder="…or paste an image URL" value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
      </div>
    </div>
  );
}
