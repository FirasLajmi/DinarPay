'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Empty, Modal, Skeleton } from '@/components/ui';
import { ICONS, type CategoryRow } from '@/lib/categories';
import { refreshCategories } from '@/lib/useCategories';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { cn, friendlyError, slugify } from '@/lib/utils';

type Row = CategoryRow & { id: string };
const blank = { id: '', name: '', slug: '', tagline: '', gradient_from: '#3B66D6', gradient_to: '#1B3374', icon: 'gamepad', sort_order: 0, is_active: true };

export default function AdminCategoriesPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [form, setForm] = useState<(typeof blank & { oldName?: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([
      sb.from('categories').select('*').order('sort_order'),
      sb.from('products').select('category'),
    ]);
    if (c.error) { toast.error('Categories table missing. Run 004_admin_everything.sql in Supabase.'); setRows([]); return; }
    setRows((c.data as Row[]) ?? []);
    const m: Record<string, number> = {};
    ((p.data as { category: string }[]) ?? []).forEach((r) => { m[r.category] = (m[r.category] ?? 0) + 1; });
    setCounts(m);
  }, [sb, toast]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!form) return;
    const name = form.name.trim();
    if (!name) return toast.error('Name is required');
    const slug = slugify(form.slug || name);
    if (slug.length < 2) return toast.error('Slug needs at least 2 letters or numbers');
    setBusy(true);
    const row = { name, slug, tagline: form.tagline.trim() || null, gradient_from: form.gradient_from, gradient_to: form.gradient_to, icon: form.icon, sort_order: Number(form.sort_order) || 0, is_active: form.is_active };
    const { error } = form.id ? await sb.from('categories').update(row).eq('id', form.id) : await sb.from('categories').insert(row);
    if (!error && form.id && form.oldName && form.oldName !== name) {
      // products point at the category by name, so keep them attached
      await sb.from('products').update({ category: name }).eq('category', form.oldName);
    }
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    toast.success('Category saved');
    setForm(null);
    refreshCategories();
    load();
  }

  async function move(r: Row, dir: -1 | 1) {
    if (!rows) return;
    const i = rows.findIndex((x) => x.id === r.id);
    const o = rows[i + dir];
    if (!o) return;
    await Promise.all([
      sb.from('categories').update({ sort_order: o.sort_order }).eq('id', r.id),
      sb.from('categories').update({ sort_order: r.sort_order }).eq('id', o.id),
    ]);
    // equal sort values would not move: normalise
    const fresh = rows.map((x) => x.id === r.id ? o.sort_order : x.id === o.id ? r.sort_order : x.sort_order);
    if (new Set(fresh).size !== fresh.length) await Promise.all(rows.map((x, idx) => sb.from('categories').update({ sort_order: (idx === i ? i + dir : idx === i + dir ? i : idx) + 1 }).eq('id', x.id)));
    refreshCategories();
    load();
  }

  async function remove(r: Row) {
    const n = counts[r.name] ?? 0;
    if (n > 0) return toast.error(`${n} product(s) still use "${r.name}". Move them to another category first, or hide this category.`);
    if (!confirm(`Delete category ${r.name}?`)) return;
    const { error } = await sb.from('categories').delete().eq('id', r.id);
    if (error) return toast.error(friendlyError(error));
    refreshCategories();
    load();
  }

  async function toggle(r: Row) {
    const { error } = await sb.from('categories').update({ is_active: !r.is_active }).eq('id', r.id);
    if (error) return toast.error(friendlyError(error));
    refreshCategories();
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="h1">Categories</h1>
          <p className="mt-1 text-sm text-zinc-400">These show in the top menu, footer, homepage and shop filters. Use the arrows to change the order.</p>
        </div>
        <button className="btn-primary" onClick={() => setForm({ ...blank, sort_order: (rows?.length ?? 0) + 1 })}><Plus className="h-4 w-4" />New category</button>
      </div>

      {rows === null && <Skeleton className="h-48" />}
      {rows && rows.length === 0 && <Empty title="No categories yet" />}
      <div className="space-y-2">
        {rows?.map((r, i) => {
          const Icon = ICONS[r.icon] ?? ICONS.gamepad;
          return (
            <div key={r.id} className={cn('flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3', !r.is_active && 'opacity-60')}>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: `linear-gradient(135deg, ${r.gradient_from}, ${r.gradient_to})` }}><Icon className="h-5 w-5 text-snow" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">{r.name} <span className="font-normal text-zinc-500">/category/{r.slug}</span></p>
                <p className="truncate text-xs text-zinc-500">{counts[r.name] ?? 0} products{r.tagline ? ` · ${r.tagline}` : ''}</p>
              </div>
              <button className="btn-ghost btn-sm" onClick={() => move(r, -1)} disabled={i === 0} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
              <button className="btn-ghost btn-sm" onClick={() => move(r, 1)} disabled={i === rows.length - 1} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
              <button className="btn-ghost btn-sm" onClick={() => toggle(r)}>{r.is_active ? 'Hide' : 'Show'}</button>
              <button className="btn-ghost btn-sm" onClick={() => setForm({ ...r, tagline: r.tagline ?? '', oldName: r.name })}><Pencil className="h-3.5 w-3.5" />Edit</button>
              <button className="btn-ghost btn-sm text-crimson" onClick={() => remove(r)} aria-label={`Delete ${r.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          );
        })}
      </div>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit category' : 'New category'}>
        {form && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><span className="label">Name</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><span className="label">Link name (slug)</span><input className="input" placeholder={slugify(form.name)} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></div>
            </div>
            <div><span className="label">Short description</span><input className="input" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="label">Colour 1</span><input type="color" className="h-10 w-full cursor-pointer rounded-lg border border-line" value={form.gradient_from} onChange={(e) => setForm({ ...form, gradient_from: e.target.value })} /></div>
              <div><span className="label">Colour 2</span><input type="color" className="h-10 w-full cursor-pointer rounded-lg border border-line" value={form.gradient_to} onChange={(e) => setForm({ ...form, gradient_to: e.target.value })} /></div>
            </div>
            <div>
              <span className="label">Icon</span>
              <div className="flex flex-wrap gap-2">
                {Object.entries(ICONS).map(([k, Icon]) => (
                  <button key={k} type="button" onClick={() => setForm({ ...form, icon: k })} aria-label={k} aria-pressed={form.icon === k}
                    className={cn('flex h-10 w-10 items-center justify-center rounded-xl border', form.icon === k ? 'border-brand bg-brand text-snow' : 'border-line bg-pill text-zinc-300 hover:bg-hover')}><Icon className="h-5 w-5" /></button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#2B4C9B]" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Visible on the store</label>
            {form.id && form.oldName !== form.name.trim() && <p className="text-xs text-amber-700">Renaming moves all products in this category to the new name.</p>}
            <button className="btn-primary w-full" onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save category</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
