'use client';

import { BulkImages } from '@/components/admin/BulkImages';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Calculator, KeyRound, Loader2, ImagePlus, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Modal, Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { cn, fmtNum, fmtTND, friendlyError, slugify } from '@/lib/utils';
import { useCategories } from '@/lib/useCategories';
import type { DeliveryType, Product, StoreSettings, Variant } from '@/lib/types';

type Stock = Record<string, { available: number; sold: number }>;
const emptyProduct = { id: '', title: '', slug: '', description: '', category: 'Games', game_tag: '', image_url: '', image_fit: 'cover', is_active: true, requires_riot_id: false, regions: '', optional_email: false, optional_profile_link: false, requires_target: false };
const emptyVariant = { id: '', product_id: '', name: '', price_tnd: '0', supplier_cost_usd: '0', use_dynamic_rate: false, delivery_type: 'manual_topup' as DeliveryType, is_active: true, stock_count: '', low_stock_at: '2', supplier_out: false, supplier_url: '', supplier_price_usd: '', supplier_note: '' };

export default function InventoryPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [stock, setStock] = useState<Stock>({});
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [pForm, setPForm] = useState<typeof emptyProduct | null>(null);
  const [vForm, setVForm] = useState<typeof emptyVariant | null>(null);
  const [busy, setBusy] = useState(false);
  const cats = useCategories();
  const [bulk, setBulk] = useState(false);
  const [importVariant, setImportVariant] = useState('');
  const [codes, setCodes] = useState('');

  const load = useCallback(async () => {
    let pq = await sb.from('products').select('*, product_variants(*)').order('sort_order').order('created_at');
    if (pq.error) pq = await sb.from('products').select('*, product_variants(*)').order('created_at');
    const [p, s, st] = await Promise.all([
      Promise.resolve(pq),
      sb.rpc('inventory_stock'),
      sb.from('store_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    setProducts((p.data as Product[]) ?? []);
    const m: Stock = {};
    ((s.data as { variant_id: string; available: number; sold: number }[]) ?? []).forEach((r) => { m[r.variant_id] = { available: Number(r.available), sold: Number(r.sold) }; });
    setStock(m);
    setSettings(st.data as StoreSettings);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const instantVariants = (products ?? []).flatMap((p) => p.product_variants.filter((v) => v.delivery_type === 'instant_key').map((v) => ({ ...v, label: `${p.title} — ${v.name}` })));
  const dynamicVariants = (products ?? []).flatMap((p) => p.product_variants.filter((v) => v.use_dynamic_rate).map((v) => ({ ...v, title: p.title })));

  function editProduct(p: Product) {
    const s = p.input_schema ?? {};
    setPForm({ id: p.id, title: p.title, slug: p.slug, description: p.description ?? '', category: p.category, game_tag: p.game_tag ?? '', image_url: p.image_url ?? '', image_fit: p.image_fit ?? 'cover', is_active: p.is_active,
      requires_riot_id: !!s.requires_riot_id, regions: (s.regions ?? []).join(', '), optional_email: !!s.optional_email, optional_profile_link: !!s.optional_profile_link, requires_target: !!s.requires_target });
  }

  async function saveProduct() {
    if (!pForm) return;
    if (!pForm.title.trim()) return toast.error('Title is required');
    setBusy(true);
    const row = {
      title: pForm.title.trim(), slug: slugify(pForm.slug || pForm.title), description: pForm.description.trim() || null, category: pForm.category.trim() || 'Games',
      game_tag: pForm.game_tag.trim() || null, image_url: pForm.image_url.trim() || null, image_fit: pForm.image_fit, is_active: pForm.is_active,
      input_schema: {
        requires_riot_id: pForm.requires_riot_id,
        regions: pForm.regions.split(',').map((r) => r.trim()).filter(Boolean),
        optional_email: pForm.optional_email, optional_profile_link: pForm.optional_profile_link, requires_target: pForm.requires_target,
      },
    };
    let { error } = pForm.id ? await sb.from('products').update(row).eq('id', pForm.id) : await sb.from('products').insert(row);
    if (error?.message.includes('image_fit')) {
      // migration 008 not run yet: save everything else
      const { image_fit: _skip, ...rest } = row;
      ({ error } = pForm.id ? await sb.from('products').update(rest).eq('id', pForm.id) : await sb.from('products').insert(rest));
      if (!error && pForm.image_fit === 'logo') toast.info?.('Saved. Run 008_image_fit.sql in Supabase to use the Logo style.');
    }
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    toast.success('Product saved');
    setPForm(null);
    load();
  }

  const [checking, setChecking] = useState(false);
  async function checkSuppliersNow() {
    setChecking(true);
    const { data, error } = await sb.functions.invoke('discord-admin', { body: { action: 'supplier_check' } });
    setChecking(false);
    if (error) {
      let msg = 'Could not reach the check. Deploy the discord-admin function first.';
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
      return toast.error(msg);
    }
    const r = data as { checked: number; changed: string[]; unknown: number };
    toast.success(r.checked === 0 ? 'No option has a supplier link yet. Add one in the variant editor.' : `${r.checked} checked.${r.changed.length ? ` Changed: ${r.changed.slice(0, 3).join('; ')}` : ' Nothing changed.'}${r.unknown ? ` ${r.unknown} could not be read.` : ''}`);
    load();
  }

  async function saveVariant() {
    if (!vForm) return;
    if (!vForm.name.trim()) return toast.error('Variant name is required');
    setBusy(true);
    const row = {
      product_id: vForm.product_id, name: vForm.name.trim(), price_tnd: Number(vForm.price_tnd) || 0, supplier_cost_usd: Number(vForm.supplier_cost_usd) || 0,
      use_dynamic_rate: vForm.use_dynamic_rate, delivery_type: vForm.delivery_type, is_active: vForm.is_active,
    };
    const url = vForm.supplier_url.trim();
    const extra = {
      stock_count: vForm.stock_count.trim() === '' ? null : Math.max(0, Math.floor(Number(vForm.stock_count) || 0)),
      low_stock_at: Math.max(0, Math.floor(Number(vForm.low_stock_at) || 0)),
      supplier_out: vForm.supplier_out,
      supplier_url: url || null,
      ...(url ? {} : { supplier_in_stock: null, supplier_price_usd: null, supplier_note: null, supplier_checked_at: null }),
    };
    if (url && !/^https:\/\/\S+$/i.test(url)) { setBusy(false); return toast.error('The supplier link must start with https://'); }
    const save = (r: object) => (vForm.id ? sb.from('product_variants').update(r).eq('id', vForm.id) : sb.from('product_variants').insert(r));
    let { error } = await save({ ...row, ...extra });
    if (error && /stock_count|low_stock_at|supplier_/.test(error.message)) {
      // migration 013 not run yet: save the basics
      ({ error } = await save(row));
      if (!error) toast.info?.('Saved. Run 013_stock_and_ticket_tools.sql in Supabase to use stock counts and the supplier link.');
    }
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    toast.success('Variant saved');
    setVForm(null);
    load();
  }

  async function moveProduct(p: Product, dir: -1 | 1) {
    const list = products ?? [];
    const i = list.findIndex((x) => x.id === p.id);
    if (!list[i + dir]) return;
    const next = [...list];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setProducts(next);
    const results = await Promise.all(next.map((x, idx) => sb.from('products').update({ sort_order: idx + 1 }).eq('id', x.id)));
    const bad = results.find((r) => r.error);
    if (bad?.error) { toast.error(bad.error.message.includes('sort_order') ? 'Run 004_admin_everything.sql in Supabase first.' : friendlyError(bad.error)); }
    load();
  }

  async function deleteProduct(p: Product) {
    if (!confirm(`Delete "${p.title}" and all its variants? This cannot be undone.`)) return;
    const { error } = await sb.from('products').delete().eq('id', p.id);
    if (error) return toast.error('This product has past orders, so it cannot be deleted. Use Edit and untick "Visible in shop" to hide it.');
    toast.success('Product deleted');
    load();
  }

  async function deleteVariant(v: Variant) {
    if (!confirm(`Delete variant "${v.name}"?`)) return;
    const { error } = await sb.from('product_variants').delete().eq('id', v.id);
    if (error) return toast.error('This variant has past orders, so it cannot be deleted. Edit it and untick Active to hide it.');
    toast.success('Variant deleted');
    setVForm(null);
    load();
  }

  async function clearUnsold(v: Variant) {
    const n = stock[v.id]?.available ?? 0;
    if (n === 0) return toast.error('No unsold keys to remove');
    if (!confirm(`Remove ${n} unsold key(s) from "${v.name}"? Sold keys are not touched.`)) return;
    const { data, error } = await sb.rpc('admin_clear_unsold_keys', { p_variant_id: v.id });
    if (error) return toast.error(error.message.includes('does not exist') ? 'Run 004_admin_everything.sql in Supabase first.' : friendlyError(error));
    toast.success(`${data} key(s) removed`);
    load();
  }

  async function recalc() {
    const { data, error } = await sb.rpc('recalculate_dynamic_prices');
    if (error) return toast.error(friendlyError(error));
    toast.success(`${data} dynamic variant(s) re-priced`);
    load();
  }

  async function importKeys() {
    const list = codes.split(/\r?\n/).map((c) => c.trim()).filter(Boolean);
    if (!importVariant) return toast.error('Choose a variant');
    if (list.length === 0) return toast.error('Paste at least one key');
    setBusy(true);
    const { data, error } = await sb.rpc('admin_import_keys', { p_variant_id: importVariant, p_codes: list });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    const r = data as { inserted: number; duplicates: number };
    toast.success(`${r.inserted} key(s) imported${r.duplicates ? `, ${r.duplicates} duplicate(s) skipped` : ''}`);
    setCodes('');
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h1">Inventory</h1>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={checking} onClick={checkSuppliersNow}>{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Check supplier stock now</button>
          <button className="btn-ghost" onClick={() => setBulk(true)}><ImagePlus className="h-4 w-4" />Bulk pictures</button>
          <button className="btn-primary" onClick={() => setPForm({ ...emptyProduct })}><Plus className="h-4 w-4" />New product</button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-4">
          <h2 className="flex items-center gap-2 font-display font-bold"><Calculator className="h-4 w-4 text-brand-soft" />USD → TND auto-pricer</h2>
          {settings && (
            <p className="text-sm text-zinc-400">1 USD = <b className="text-zinc-100">{settings.usd_to_tnd_rate}</b> TND · margin <b className="text-zinc-100">{settings.default_margin_percent}%</b> · prices round up to 0.5 TND. Change the rate in Settings; dynamic variants re-price automatically.</p>
          )}
          <div className="max-h-40 overflow-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead className="bg-canvas text-left text-zinc-500"><tr><th className="p-2">Variant</th><th>Cost $</th><th>Price</th></tr></thead>
              <tbody>{dynamicVariants.length === 0 ? <tr><td className="p-3 text-zinc-500" colSpan={3}>No dynamic-rate variants</td></tr> :
                dynamicVariants.map((v) => <tr key={v.id} className="border-t border-line"><td className="p-2">{v.title} — {v.name}</td><td>{fmtNum(v.supplier_cost_usd)}</td><td>{fmtTND(v.price_tnd)}</td></tr>)}</tbody>
            </table>
          </div>
          <button className="btn-ghost btn-sm" onClick={recalc}>Recalculate now</button>
        </div>

        <div className="card space-y-3 p-4">
          <h2 className="flex items-center gap-2 font-display font-bold"><KeyRound className="h-4 w-4 text-discord" />Bulk key importer</h2>
          <select className="input" value={importVariant} onChange={(e) => setImportVariant(e.target.value)}>
            <option value="">Choose an instant-key variant…</option>
            {instantVariants.map((v) => <option key={v.id} value={v.id}>{v.label} ({stock[v.id]?.available ?? 0} in stock)</option>)}
          </select>
          <textarea className="input min-h-[110px] font-mono text-xs" placeholder={'One key per line\nXXXXX-XXXXX-XXXXX'} value={codes} onChange={(e) => setCodes(e.target.value)} />
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-500">{codes.split(/\r?\n/).filter((l) => l.trim()).length} line(s) · duplicates are skipped</span>
            <button className="btn-primary btn-sm" onClick={importKeys} disabled={busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Import keys</button>
          </div>
        </div>
      </div>

      {products === null && <Skeleton className="h-48" />}
      {products?.map((p, pi) => (
        <section key={p.id} className="card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
            <div>
              <p className="font-display font-bold">{p.title} {!p.is_active && <span className="badge border-zinc-600 bg-zinc-800 text-zinc-300">Hidden</span>}</p>
              <p className="text-xs text-zinc-500">{p.category} · /{p.slug}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost btn-sm" onClick={() => moveProduct(p, -1)} disabled={pi === 0} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button className="btn-ghost btn-sm" onClick={() => moveProduct(p, 1)} disabled={pi === (products?.length ?? 0) - 1} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
              <button className="btn-ghost btn-sm text-crimson" onClick={() => deleteProduct(p)} aria-label={`Delete ${p.title}`}><Trash2 className="h-3.5 w-3.5" /></button>
              <button className="btn-ghost btn-sm" onClick={() => editProduct(p)}><Pencil className="h-3.5 w-3.5" />Edit</button>
              <button className="btn-ghost btn-sm" onClick={() => setVForm({ ...emptyVariant, product_id: p.id })}><Plus className="h-3.5 w-3.5" />Variant</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-zinc-500"><tr><th className="p-3">Variant</th><th>Price</th><th>Cost</th><th>Delivery</th><th>Stock</th><th /></tr></thead>
              <tbody>
                {p.product_variants.map((v: Variant) => {
                  const s = stock[v.id];
                  return (
                    <tr key={v.id} className={cn('border-t border-line', !v.is_active && 'opacity-50')}>
                      <td className="p-3">{v.name}{v.use_dynamic_rate && <span className="badge ml-2 border-brand/40 bg-brand/10 py-0 text-brand-soft">dynamic</span>}</td>
                      <td>{fmtTND(v.price_tnd)}</td>
                      <td className="text-zinc-400">${fmtNum(v.supplier_cost_usd)}</td>
                      <td>{v.delivery_type === 'instant_key' ? <span className="text-discord">Instant key</span> : 'Manual'}</td>
                      <td className="py-2 pr-2 text-xs">
                        {v.delivery_type === 'instant_key'
                          ? <span className={cn(s && s.available > 0 ? 'text-emerald' : 'text-crimson')}>{s?.available ?? 0} keys <span className="text-zinc-500">/ {s?.sold ?? 0} sold</span></span>
                          : v.stock_count == null ? <span className="text-zinc-500">No limit</span>
                          : <span className={cn(v.stock_count === 0 ? 'text-crimson' : v.stock_count <= (v.low_stock_at ?? 2) ? 'text-amber-400' : 'text-emerald')}>{v.stock_count} left</span>}
                        {v.supplier_out && <span className="badge ml-1.5 border-crimson/40 bg-crimson/10 py-0 text-crimson">Out (by hand)</span>}
                        {v.supplier_url && (
                          <span className="mt-0.5 block text-[11px]" title={v.supplier_note ?? ''}>
                            {v.supplier_in_stock === false ? <span className="text-crimson">Supplier: out of stock</span> : v.supplier_in_stock === true ? <span className="text-emerald">Supplier: in stock</span> : <span className="text-zinc-500">Supplier: not checked yet</span>}
                            {v.supplier_price_usd != null && <span className={cn('ml-1.5', Number(v.supplier_price_usd) > Number(v.supplier_cost_usd) ? 'text-amber-400' : 'text-zinc-500')}>${fmtNum(v.supplier_price_usd)}</span>}
                          </span>
                        )}
                      </td>
                      <td className="space-x-1 whitespace-nowrap pr-3 text-right">{v.delivery_type === 'instant_key' && (s?.available ?? 0) > 0 && <button className="btn-ghost btn-sm" onClick={() => clearUnsold(v)}>Clear keys</button>}<button className="btn-ghost btn-sm" onClick={() => setVForm({ id: v.id, product_id: v.product_id, name: v.name, price_tnd: String(v.price_tnd), supplier_cost_usd: String(v.supplier_cost_usd), use_dynamic_rate: v.use_dynamic_rate, delivery_type: v.delivery_type, is_active: v.is_active, stock_count: v.stock_count == null ? '' : String(v.stock_count), low_stock_at: String(v.low_stock_at ?? 2), supplier_out: v.supplier_out === true, supplier_url: v.supplier_url ?? '', supplier_price_usd: v.supplier_price_usd == null ? '' : String(v.supplier_price_usd), supplier_note: v.supplier_note ?? '' })}>Edit</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <BulkImages open={bulk} onClose={() => setBulk(false)} products={(products ?? []).map((p) => ({ id: p.id, title: p.title, slug: p.slug }))} onDone={load} />

      <Modal open={!!pForm} onClose={() => setPForm(null)} title={pForm?.id ? 'Edit product' : 'New product'} wide>
        {pForm && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Title"><input className="input" value={pForm.title} onChange={(e) => setPForm({ ...pForm, title: e.target.value })} /></Field>
              <Field label="Slug"><input className="input" placeholder={slugify(pForm.title)} value={pForm.slug} onChange={(e) => setPForm({ ...pForm, slug: e.target.value })} /></Field>
              <Field label="Category"><select className="input" value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value })}>{[...new Set([...cats.map((c) => c.name), pForm.category])].filter(Boolean).map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
              <Field label="Game tag (valorant, lol, steam, discord, psn, usd)"><input className="input" value={pForm.game_tag} onChange={(e) => setPForm({ ...pForm, game_tag: e.target.value })} /></Field>
            </div>
            <ImageUpload folder="products" label="Product image (16:10 works best)" value={pForm.image_url} onChange={(url) => setPForm({ ...pForm, image_url: url })} />
            <Field label="Image style">
              <select className="input" value={pForm.image_fit} onChange={(e) => setPForm({ ...pForm, image_fit: e.target.value as 'cover' | 'logo' })}>
                <option value="cover">Photo or banner: fills the whole card</option>
                <option value="logo">Logo: shown whole, centred, never cropped</option>
              </select>
            </Field>
            <Field label="Description"><textarea className="input min-h-[70px]" value={pForm.description} onChange={(e) => setPForm({ ...pForm, description: e.target.value })} /></Field>
            <Field label="Regions (comma separated, leave empty for none)"><input className="input" placeholder="EUW, MENA, TR, NA" value={pForm.regions} onChange={(e) => setPForm({ ...pForm, regions: e.target.value })} /></Field>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {([['requires_riot_id', 'Requires Riot ID'], ['requires_target', 'Requires target platform'], ['optional_email', 'Optional email'], ['optional_profile_link', 'Optional profile link'], ['is_active', 'Visible in shop']] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" className="accent-[#2B4C9B]" checked={pForm[k]} onChange={(e) => setPForm({ ...pForm, [k]: e.target.checked })} />{l}</label>
              ))}
            </div>
            <button className="btn-primary w-full" onClick={saveProduct} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save product</button>
          </div>
        )}
      </Modal>

      <Modal open={!!vForm} onClose={() => setVForm(null)} title={vForm?.id ? 'Edit variant' : 'New variant'}>
        {vForm && (
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={vForm.name} onChange={(e) => setVForm({ ...vForm, name: e.target.value })} placeholder="e.g. 1,000 VP" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Price (TND)"><input type="number" step="0.5" min="0" className="input" disabled={vForm.use_dynamic_rate} value={vForm.price_tnd} onChange={(e) => setVForm({ ...vForm, price_tnd: e.target.value })} /></Field>
              <Field label="Supplier cost (USD)"><input type="number" step="0.01" min="0" className="input" value={vForm.supplier_cost_usd} onChange={(e) => setVForm({ ...vForm, supplier_cost_usd: e.target.value })} /></Field>
            </div>
            <Field label="Delivery">
              <select className="input" value={vForm.delivery_type} onChange={(e) => setVForm({ ...vForm, delivery_type: e.target.value as DeliveryType })}>
                <option value="manual_topup">Manual top-up (staff delivers)</option>
                <option value="instant_key">Instant key (from stock)</option>
              </select>
            </Field>
            <div className="space-y-3 rounded-xl border border-line p-3">
              <p className="text-sm font-semibold">Stock</p>
              <Field label="Supplier page link (the site checks it every few minutes: In stock / Out of stock)">
                <input className="input" placeholder="https://wassitistore.com/p/916" value={vForm.supplier_url} onChange={(e) => setVForm({ ...vForm, supplier_url: e.target.value })} />
              </Field>
              {vForm.supplier_url && vForm.supplier_note && <p className="text-xs text-zinc-500">Last check: {vForm.supplier_note}{vForm.supplier_price_usd ? ` · supplier price $${vForm.supplier_price_usd}` : ''}</p>}
              {vForm.supplier_url && vForm.supplier_price_usd && Number(vForm.supplier_price_usd) !== Number(vForm.supplier_cost_usd) && (
                <button type="button" className="btn-ghost btn-sm" onClick={() => setVForm({ ...vForm, supplier_cost_usd: vForm.supplier_price_usd })}>Use supplier price ${vForm.supplier_price_usd} as my cost</button>
              )}
              {vForm.delivery_type === 'manual_topup' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Units I can still sell (empty = no limit)"><input type="number" min="0" className="input" value={vForm.stock_count} onChange={(e) => setVForm({ ...vForm, stock_count: e.target.value })} /></Field>
                  <Field label="Show “only N left” at or below"><input type="number" min="0" className="input" value={vForm.low_stock_at} onChange={(e) => setVForm({ ...vForm, low_stock_at: e.target.value })} /></Field>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#2B4C9B]" checked={vForm.supplier_out} onChange={(e) => setVForm({ ...vForm, supplier_out: e.target.checked })} />Mark out of stock by hand</label>
              <p className="text-xs text-zinc-500">An option shows as out of stock when the supplier page says so, when units reach 0, or when you mark it. Orders subtract units automatically; rejected orders give them back.</p>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#2B4C9B]" checked={vForm.use_dynamic_rate} onChange={(e) => setVForm({ ...vForm, use_dynamic_rate: e.target.checked })} />Price from live USD rate (cost × rate × margin)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#2B4C9B]" checked={vForm.is_active} onChange={(e) => setVForm({ ...vForm, is_active: e.target.checked })} />Active</label>
            <button className="btn-primary w-full" onClick={saveVariant} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save variant</button>
            {vForm.id && <button className="btn-ghost w-full text-crimson" onClick={() => { const v = products?.flatMap((p) => p.product_variants).find((x) => x.id === vForm.id); if (v) deleteVariant(v); }}>Delete variant</button>}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="label">{label}</span>{children}</div>;
}
