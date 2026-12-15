'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { Empty, Modal, Skeleton } from '@/components/ui';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { cn, friendlyError, timeAgo } from '@/lib/utils';
import type { HeroSlide, Product } from '@/lib/types';

const BADGES = ['Instant', 'Best seller', 'Trending', 'New product'] as const;
const ICONS = ['gauge', 'zap', 'wallet', 'headset', 'shield', 'key', 'globe', 'sparkles'];
const HEX = /^#[0-9A-Fa-f]{6}$/;

type SlideForm = {
  id?: string; headline: string; highlight_badge: string; subtitle: string; price_sticker_text: string; product_id: string;
  cta_text: string; cta_href: string; gradient_from: string; gradient_to: string; artwork_url: string;
  pills: { icon: string; label: string }[]; is_active: boolean;
};
const blank = (): SlideForm => ({
  headline: '', highlight_badge: '', subtitle: '', price_sticker_text: '', product_id: '', cta_text: 'ORDER NOW', cta_href: '/shop',
  gradient_from: '#3B66D6', gradient_to: '#2B4C9B', artwork_url: '', pills: [{ icon: 'zap', label: 'Fast Delivery' }, { icon: 'wallet', label: 'D17 & Flouci' }], is_active: true,
});

interface ReviewRow { id: string; rating: number; comment: string; is_featured: boolean; created_at: string; products: { title: string } | null; profiles: { username: string | null; email: string | null } | null }

export function StorefrontCMS() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<'hero' | 'products' | 'reviews'>('hero');
  const [slides, setSlides] = useState<HeroSlide[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [reviews, setReviews] = useState<ReviewRow[] | null>(null);
  const [form, setForm] = useState<SlideForm | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, p, r] = await Promise.all([
      sb.from('hero_slides').select('*').order('sort_order'),
      sb.from('products').select('*, product_variants(*)').order('title'),
      sb.from('product_reviews').select('id, rating, comment, is_featured, created_at, products(title), profiles(username, email)').order('created_at', { ascending: false }).limit(100),
    ]);
    setSlides((s.data as HeroSlide[]) ?? []);
    setProducts((p.data as Product[]) ?? []);
    setReviews((r.data as unknown as ReviewRow[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const fail = (e: unknown) => toast.error(friendlyError(e));

  async function saveSlide() {
    if (!form) return;
    if (!form.headline.trim() || !form.subtitle.trim()) return toast.error('Headline and subtitle are required.');
    if (!HEX.test(form.gradient_from) || !HEX.test(form.gradient_to)) return toast.error('Gradient colours must be hex like #F59E0B.');
    setBusy(true);
    const row = {
      headline: form.headline.trim(), highlight_badge: form.highlight_badge.trim() || null, subtitle: form.subtitle.trim(),
      price_sticker_text: form.price_sticker_text.trim() || null, product_id: form.product_id || null,
      cta_text: form.cta_text.trim() || 'ORDER NOW', cta_href: form.cta_href.trim() || '/shop',
      gradient_from: form.gradient_from, gradient_to: form.gradient_to, artwork_url: form.artwork_url.trim() || null,
      feature_pills: form.pills.filter((p) => p.label.trim()).slice(0, 4).map((p) => ({ icon: p.icon, label: p.label.trim() })), is_active: form.is_active,
    };
    const { error } = form.id
      ? await sb.from('hero_slides').update(row).eq('id', form.id)
      : await sb.from('hero_slides').insert({ ...row, sort_order: (slides?.at(-1)?.sort_order ?? 0) + 1 });
    setBusy(false);
    if (error) return fail(error);
    toast.success('Slide saved.');
    setForm(null);
    load();
  }

  async function move(i: number, dir: -1 | 1) {
    if (!slides) return;
    const a = slides[i], b = slides[i + dir];
    if (!b) return;
    // swap sort_order; if equal, re-number so the swap is visible
    const [oa, ob] = a.sort_order === b.sort_order ? [i + dir, i] : [b.sort_order, a.sort_order];
    const r = await Promise.all([sb.from('hero_slides').update({ sort_order: oa }).eq('id', a.id), sb.from('hero_slides').update({ sort_order: ob }).eq('id', b.id)]);
    if (r[0].error || r[1].error) return fail(r[0].error ?? r[1].error);
    load();
  }

  async function toggleSlide(s: HeroSlide) {
    const { error } = await sb.from('hero_slides').update({ is_active: !s.is_active }).eq('id', s.id);
    if (error) return fail(error);
    load();
  }
  async function deleteSlide(s: HeroSlide) {
    if (!confirm(`Delete slide "${s.headline}"?`)) return;
    const { error } = await sb.from('hero_slides').delete().eq('id', s.id);
    if (error) return fail(error);
    load();
  }

  async function updateProduct(id: string, patch: Partial<Pick<Product, 'badge_text' | 'is_trending'>>) {
    const { error } = await sb.from('products').update(patch).eq('id', id);
    if (error) return fail(error);
    setProducts((p) => (p ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  async function featureReview(r: ReviewRow) {
    const { error } = await sb.from('product_reviews').update({ is_featured: !r.is_featured }).eq('id', r.id);
    if (error) return fail(error);
    load();
  }
  async function deleteReview(r: ReviewRow) {
    if (!confirm('Delete this review? Product rating stats will be recalculated.')) return;
    const { error } = await sb.from('product_reviews').delete().eq('id', r.id);
    if (error) return fail(error);
    load();
  }

  const tabs = [['hero', 'Hero slides'], ['products', 'Product badges'], ['reviews', 'Reviews']] as const;
  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Storefront</h1>
        <p className="mt-1 text-sm text-zinc-400">Hero banners, product badges and customer reviews shown on the homepage.</p>
      </div>
      <div className="inline-flex rounded-xl border border-white/10 bg-pill p-1 text-sm">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn('rounded-lg px-4 py-1.5 font-medium', tab === k ? 'bg-brand text-canvas' : 'text-zinc-400')}>{l}</button>)}
      </div>

      {tab === 'hero' && (
        <div className="space-y-3">
          <button className="btn-primary" onClick={() => setForm(blank())}><Plus className="h-4 w-4" />New slide</button>
          {slides === null && <Skeleton className="h-32" />}
          {slides?.length === 0 && <Empty title="No hero slides" text="The homepage hides the banner until you add one." />}
          {slides?.map((s, i) => (
            <div key={s.id} className={cn('flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.07] bg-surface p-3', !s.is_active && 'opacity-60')}>
              <div className="h-14 w-24 shrink-0 rounded-lg" style={{ background: `linear-gradient(135deg, ${s.gradient_from}, ${s.gradient_to})` }} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-snow">{s.headline}{s.highlight_badge && <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold text-snow">{s.highlight_badge}</span>}</p>
                <p className="truncate text-xs text-zinc-400">{s.subtitle}</p>
              </div>
              <div className="flex items-center gap-1">
                <button className="btn-ghost btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button className="btn-ghost btn-sm" onClick={() => move(i, 1)} disabled={i === slides.length - 1} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button className="btn-ghost btn-sm" onClick={() => toggleSlide(s)} aria-label={s.is_active ? 'Hide' : 'Show'}>{s.is_active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</button>
                <button className="btn-ghost btn-sm" aria-label="Edit" onClick={() => setForm({
                  id: s.id, headline: s.headline, highlight_badge: s.highlight_badge ?? '', subtitle: s.subtitle, price_sticker_text: s.price_sticker_text ?? '', product_id: s.product_id ?? '',
                  cta_text: s.cta_text, cta_href: s.cta_href, gradient_from: s.gradient_from, gradient_to: s.gradient_to, artwork_url: s.artwork_url ?? '', pills: s.feature_pills, is_active: s.is_active })}><Pencil className="h-3.5 w-3.5" /></button>
                <button className="btn-danger btn-sm" onClick={() => deleteSlide(s)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-2">
          {!isAdmin && <p className="rounded-xl border border-white/10 bg-surface p-3 text-sm text-zinc-400">Only admins can change product badges.</p>}
          {products === null && <Skeleton className="h-32" />}
          {products?.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.07] bg-surface p-3">
              <div className="min-w-0 flex-1"><p className="truncate font-semibold text-white">{p.title}</p><p className="text-xs text-zinc-500">{p.category}{!p.is_active && ' · inactive'}</p></div>
              <select className="input !w-auto" disabled={!isAdmin} value={p.badge_text ?? ''} onChange={(e) => updateProduct(p.id, { badge_text: (e.target.value || null) as Product['badge_text'] })} aria-label={`Badge for ${p.title}`}>
                <option value="">No badge</option>
                {BADGES.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm text-zinc-300"><input type="checkbox" className="accent-[#2B4C9B]" disabled={!isAdmin} checked={p.is_trending} onChange={(e) => updateProduct(p.id, { is_trending: e.target.checked })} />Trending row</label>
            </div>
          ))}
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-2">
          {reviews === null && <Skeleton className="h-32" />}
          {reviews?.length === 0 && <Empty title="No reviews yet" text="Reviews appear here when customers with completed orders submit them." />}
          {reviews?.map((r) => (
            <div key={r.id} className="flex flex-wrap items-start gap-3 rounded-2xl border border-white/[0.07] bg-surface p-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold text-white">{r.products?.title ?? 'Product'}<span className="inline-flex text-brand">{'★'.repeat(r.rating)}<span className="text-zinc-700">{'★'.repeat(5 - r.rating)}</span></span></p>
                <p className="mt-1 text-sm text-zinc-300">{r.comment}</p>
                <p className="mt-1 text-xs text-zinc-500">{r.profiles?.username || r.profiles?.email || 'user'} · {timeAgo(r.created_at)}</p>
              </div>
              <button className={cn('btn-sm', r.is_featured ? 'btn-primary' : 'btn-ghost')} onClick={() => featureReview(r)}><Star className="h-3.5 w-3.5" />{r.is_featured ? 'Featured' : 'Feature'}</button>
              <button className="btn-danger btn-sm" onClick={() => deleteReview(r)} aria-label="Delete review"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit slide' : 'New slide'} wide>
        {form && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Headline"><input className="input" value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} maxLength={60} /></Field>
              <Field label="Badge (e.g. PRO, HOT)"><input className="input" value={form.highlight_badge} onChange={(e) => setForm({ ...form, highlight_badge: e.target.value })} maxLength={12} /></Field>
            </div>
            <Field label="Subtitle"><input className="input" value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} maxLength={140} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Linked product (live starting price on the sticker)">
                <select className="input" value={form.product_id} onChange={(e) => {
                  const p = products?.find((x) => x.id === e.target.value);
                  setForm({ ...form, product_id: e.target.value, cta_href: p ? `/product/${p.slug}` : form.cta_href });
                }}>
                  <option value="">None</option>
                  {products?.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </Field>
              <Field label="Fixed sticker text (optional, overrides price)"><input className="input" value={form.price_sticker_text} onChange={(e) => setForm({ ...form, price_sticker_text: e.target.value })} maxLength={20} placeholder="Instant Key" /></Field>
              <Field label="Button text"><input className="input" value={form.cta_text} onChange={(e) => setForm({ ...form, cta_text: e.target.value })} maxLength={20} /></Field>
              <Field label="Button link"><input className="input" value={form.cta_href} onChange={(e) => setForm({ ...form, cta_href: e.target.value })} /></Field>
              <Field label="Gradient from"><div className="flex gap-2"><input type="color" className="h-10 w-12 rounded bg-transparent" value={HEX.test(form.gradient_from) ? form.gradient_from : '#3B66D6'} onChange={(e) => setForm({ ...form, gradient_from: e.target.value.toUpperCase() })} /><input className="input font-mono" value={form.gradient_from} onChange={(e) => setForm({ ...form, gradient_from: e.target.value })} /></div></Field>
              <Field label="Gradient to"><div className="flex gap-2"><input type="color" className="h-10 w-12 rounded bg-transparent" value={HEX.test(form.gradient_to) ? form.gradient_to : '#2B4C9B'} onChange={(e) => setForm({ ...form, gradient_to: e.target.value.toUpperCase() })} /><input className="input font-mono" value={form.gradient_to} onChange={(e) => setForm({ ...form, gradient_to: e.target.value })} /></div></Field>
            </div>
            <ImageUpload folder="hero" label="Artwork (optional: otherwise the product image is used)" value={form.artwork_url} onChange={(url) => setForm({ ...form, artwork_url: url })} />
            <div>
              <span className="label">Feature cards (max 4)</span>
              <div className="space-y-2">
                {form.pills.map((p, i) => (
                  <div key={i} className="flex gap-2">
                    <select className="input !w-32" value={p.icon} onChange={(e) => setForm({ ...form, pills: form.pills.map((x, j) => (j === i ? { ...x, icon: e.target.value } : x)) })}>{ICONS.map((ic) => <option key={ic}>{ic}</option>)}</select>
                    <input className="input" value={p.label} maxLength={28} onChange={(e) => setForm({ ...form, pills: form.pills.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                    <button className="btn-ghost btn-sm" onClick={() => setForm({ ...form, pills: form.pills.filter((_, j) => j !== i) })} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {form.pills.length < 4 && <button className="btn-ghost btn-sm" onClick={() => setForm({ ...form, pills: [...form.pills, { icon: 'zap', label: '' }] })}><Plus className="h-3.5 w-3.5" />Add card</button>}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#2B4C9B]" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Visible on the homepage</label>
            <div className="h-10 rounded-xl" style={{ background: `linear-gradient(135deg, ${HEX.test(form.gradient_from) ? form.gradient_from : '#444'}, ${HEX.test(form.gradient_to) ? form.gradient_to : '#222'})` }} aria-hidden />
            <button className="btn-primary w-full" onClick={saveSlide} disabled={busy}>Save slide</button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="label">{label}</span>{children}</div>;
}
