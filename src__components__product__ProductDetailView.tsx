'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, Globe, Headset, ShoppingCart, Zap } from 'lucide-react';
import { ProductReviewForm } from '@/components/product/ProductReviewForm';
import { CustomerReviewsRow, Stars } from '@/components/storefront/CustomerReviewsRow';
import { Price } from '@/components/ui';
import { ProductArt } from '@/components/storefront/ProductArt';
import { useStockLevels } from '@/lib/stock';
import { useCart } from '@/lib/cart';
import { useToast } from '@/lib/toast';
import { cn, RIOT_ID_REGEX } from '@/lib/utils';
import type { Product, TargetInfo } from '@/lib/types';

export function ProductDetailView({ product }: { product: Product }) {
  const router = useRouter();
  const toast = useToast();
  const { addItem } = useCart();
  const variants = useMemo(() => product.product_variants.filter((v) => v.is_active).sort((a, b) => Number(a.price_tnd) - Number(b.price_tnd)), [product]);
  const schema = product.input_schema ?? {};
  const regions = schema.regions ?? [];

  const [variantId, setVariantId] = useState(variants[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const [riotId, setRiotId] = useState('');
  const [region, setRegion] = useState('');
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');
  const [target, setTarget] = useState('');
  const [touched, setTouched] = useState(false);
  const levels = useStockLevels();
  const stock: Record<string, boolean> = Object.fromEntries(Object.entries(levels).map(([k, l]) => [k, l.in_stock]));

  const variant = variants.find((v) => v.id === variantId);
  const inStock = variant ? stock[variant.id] !== false : false;

  const riotOk = !schema.requires_riot_id || RIOT_ID_REGEX.test(riotId.trim());
  const regionOk = regions.length === 0 || regions.includes(region);
  const targetOk = !schema.requires_target || target.trim().length >= 3;
  const valid = riotOk && regionOk && targetOk && !!variant && inStock;

  function buildItem() {
    if (!variant) return null;
    const t: TargetInfo = {};
    if (schema.requires_riot_id) t.riot_id = riotId.trim();
    if (regions.length) t.region = region;
    if (schema.requires_target) t.target = target.trim();
    if (email.trim()) t.email = email.trim();
    if (link.trim()) t.profile_link = link.trim();
    return {
      kind: 'variant' as const,
      key: `${variant.id}|${t.riot_id ?? ''}|${t.region ?? ''}|${t.target ?? ''}|${t.email ?? ''}|${t.profile_link ?? ''}`,
      productId: product.id, productTitle: product.title, productSlug: product.slug, gameTag: product.game_tag,
      variantId: variant.id, variantName: variant.name, unitPrice: Number(variant.price_tnd),
      deliveryType: variant.delivery_type, quantity: variant.delivery_type === 'instant_key' ? qty : Math.min(qty, 10), target: t,
    };
  }

  function add(goToCart: boolean) {
    setTouched(true);
    if (!valid) return toast.error('Please complete the required fields first.');
    const item = buildItem();
    if (!item) return;
    addItem(item);
    toast.success(`${product.title} — ${item.variantName} added to cart`);
    if (goToCart) router.push('/cart');
  }

  const [tab, setTab] = useState<'description' | 'guide' | 'reviews'>('description');

  // Real bundle saving: "N Months" variants compared with the cheapest 1-month variant of the same product.
  const monthly = variants.find((v) => /\b1 month\b/i.test(v.name));
  const saving = (v: (typeof variants)[number]) => {
    const m = /(\d+)\s*months?/i.exec(v.name);
    if (!monthly || !m || Number(m[1]) < 2) return 0;
    const full = Number(monthly.price_tnd) * Number(m[1]);
    return full > 0 ? Math.round((1 - Number(v.price_tnd) / full) * 100) : 0;
  };
  const total = (variant ? Number(variant.price_tnd) : 0) * qty;
  const isInstant = variant?.delivery_type === 'instant_key';
  const targetLabel = schema.target_label ?? 'Target platform / account link';

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-10 md:py-9">
      <Link href="/shop" className="text-sm text-gray-400 hover:text-brand">← Back to shop</Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-white/[0.06]">
            <ProductArt product={product} />
            {product.badge_text && <span className="absolute right-3 top-3 rounded-full bg-brand px-3 py-1 text-xs font-extrabold tracking-wide text-canvas shadow-md">{product.badge_text}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <TrustPill icon={<Zap className="h-3.5 w-3.5 text-brand" />} text="Instant Digital Delivery" />
            <TrustPill icon={<Globe className="h-3.5 w-3.5 text-brand" />} text="D17, Flouci & Wallet" />
            <TrustPill icon={<Headset className="h-3.5 w-3.5 text-blurple" />} text="Live Discord-Synced Support" />
          </div>

          <div className="rounded-2xl border border-white/[0.06] bg-surface">
            <div className="flex border-b border-white/[0.07] text-sm font-semibold" role="tablist">
              {([['description', 'Description'], ['guide', 'Activation Guide'], ['reviews', `Verified Reviews${product.review_count ? ` (${product.review_count})` : ''}`]] as const).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={cn('flex-1 px-3 py-3 transition', tab === k ? 'border-b-2 border-brand text-brand' : 'text-gray-400 hover:text-white')}>{l}</button>
              ))}
            </div>
            <div className="p-4 text-sm text-gray-300">
              {tab === 'description' && (product.description ?? 'No description yet.')}
              {tab === 'guide' && (
                <ol className="list-decimal space-y-2 pl-5">
                  <li>Choose an amount and fill in the account details requested on the right.</li>
                  <li>Pay with Site Wallet, D17, Flouci, Sobflous or bank transfer and upload your receipt.</li>
                  {isInstant
                    ? <li>Once our team verifies the payment, your key appears in the Key Reveal Vault under My Orders. Redeem it on the official platform.</li>
                    : <li>Once the payment is verified, our staff completes the delivery on your account and updates your order chat.</li>}
                  <li>Need help? Use the chat bubble: it is synced with our Discord team.</li>
                </ol>
              )}
              {tab === 'reviews' && (
                <div className="space-y-4">
                  {product.review_count > 0 && (
                    <div className="flex items-center gap-2"><Stars value={Math.round(Number(product.rating_avg))} /><span className="num text-sm font-semibold text-white">{Number(product.rating_avg).toFixed(1)}</span><span className="text-xs text-gray-400">({product.review_count})</span></div>
                  )}
                  <ProductReviewForm productId={product.id} />
                  <ReviewsList productId={product.id} />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-white/[0.06] bg-surface p-5 md:p-8 lg:col-span-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{product.category}</p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-white">{product.title}</h1>
            {product.review_count > 0 && (
              <p className="mt-2 flex items-center gap-2 text-sm text-gray-400"><Stars value={Math.round(Number(product.rating_avg))} /><span className="num">{Number(product.rating_avg).toFixed(1)} ({product.review_count})</span></p>
            )}
          </div>

          <div>
            <h2 className="mb-3 text-sm font-bold text-white">1. Choose an amount</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {variants.map((v) => {
                const out = stock[v.id] === false;
                const lv = levels[v.id];
                const save = saving(v);
                const active = variantId === v.id;
                return (
                  <button key={v.id} disabled={out} onClick={() => setVariantId(v.id)}
                    className={cn('relative rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40',
                      active ? 'border-brand bg-brand/10 ring-1 ring-brand' : 'border-white/10 hover:bg-hover')}>
                    {active && <Check className="absolute right-2 top-2 h-4 w-4 text-brand" />}
                    <p className="pr-5 text-sm font-semibold text-white">{v.name}</p>
                    <Price value={v.price_tnd} className="mt-1" />
                    <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-gray-400">
                      {out ? <span className="text-crimson">Out of stock</span> : lv?.low ? <span className="font-semibold text-amber-400">Only {lv.units} left</span> : v.delivery_type === 'instant_key'
                        ? <span className="inline-flex items-center gap-1 text-emerald"><span className="h-1.5 w-1.5 rounded-full bg-emerald" />In stock · Instant key</span> : 'Manual delivery'}
                    </p>
                    {save > 0 && <span className="mt-1.5 inline-block rounded-full bg-emerald/15 px-2 py-0.5 text-[10px] font-bold text-emerald">Save {save}%</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {(schema.requires_riot_id || regions.length > 0 || schema.requires_target || schema.optional_email || schema.optional_profile_link) && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">2. Account details</h2>
              {schema.requires_riot_id && (
                <div>
                  <label className="label" htmlFor="riot">Riot ID</label>
                  <input id="riot" className={cn('input', touched && !riotOk && 'border-crimson')} placeholder="PlayerName#EUW1" value={riotId} onChange={(e) => setRiotId(e.target.value)} onBlur={() => setRiotId((r) => r.trim())} maxLength={22} />
                  <p className={cn('mt-1 text-xs', riotId && !riotOk ? 'text-crimson' : riotId && riotOk ? 'text-emerald' : 'text-gray-500')}>
                    {riotId && riotOk ? '✓ Riot ID looks valid' : 'Format: Name#TAG, name 3–16 letters/numbers, tag 3–5 characters.'}
                  </p>
                </div>
              )}
              {regions.length > 0 && (
                <div>
                  <span className="label">Region</span>
                  <div className="flex flex-wrap gap-2">
                    {regions.map((r) => (
                      <button key={r} type="button" onClick={() => setRegion(r)}
                        className={cn('rounded-full border px-4 py-2 text-sm font-medium', region === r ? 'border-brand bg-brand text-canvas' : touched && !regionOk ? 'border-crimson/60 text-zinc-300' : 'border-white/10 text-zinc-300 hover:bg-hover')}>{r}</button>
                    ))}
                  </div>
                </div>
              )}
              {schema.requires_target && (
                <div>
                  <label className="label" htmlFor="tgt">{targetLabel}</label>
                  <input id="tgt" className={cn('input', touched && !targetOk && 'border-crimson')} placeholder={schema.target_label ?? 'e.g. Steam profile URL, PayPal email…'} value={target} onChange={(e) => setTarget(e.target.value)} onBlur={() => setTarget((t) => t.trim())} maxLength={300} />
                </div>
              )}
              {schema.optional_email && (
                <div>
                  <label className="label" htmlFor="em">Email (optional)</label>
                  <input id="em" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Where should we send updates?" />
                </div>
              )}
              {schema.optional_profile_link && (
                <div>
                  <label className="label" htmlFor="pl">Profile link (optional)</label>
                  <input id="pl" className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
                </div>
              )}
            </div>
          )}

          <div className="space-y-4 border-t border-white/[0.07] pt-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-400">Quantity</span>
              <div className="flex items-center gap-1 rounded-full border border-white/10 bg-pill">
                <button className="px-3 py-1.5 text-zinc-300 hover:text-white" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease">−</button>
                <span className="num w-6 text-center text-sm text-white">{qty}</span>
                <button className="px-3 py-1.5 text-zinc-300 hover:text-white" onClick={() => setQty((q) => Math.min(10, q + 1))} aria-label="Increase">+</button>
              </div>
            </div>
            <div className="flex items-center justify-between"><span className="text-sm text-gray-400">Total</span><Price value={total} size="lg" /></div>
            <button className="w-full rounded-xl bg-brand py-4 text-base font-extrabold text-canvas transition hover:bg-brand-hover disabled:opacity-50" onClick={() => add(true)} disabled={!variant || !inStock}>Buy Now</button>
            <button className="btn-ghost w-full py-3.5" onClick={() => add(false)} disabled={!variant || !inStock}><ShoppingCart className="h-4 w-4" />Add to Cart</button>
            {!inStock && variant && <p className="text-center text-xs text-crimson">This variant is out of stock.</p>}
          </div>
        </div>
      </div>

      {/* phones: price and Buy Now stay visible above the bottom nav */}
      <div className="fixed inset-x-0 bottom-[57px] z-30 flex items-center justify-between gap-3 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="min-w-0"><p className="truncate text-xs text-zinc-400">{variant?.name ?? product.title}</p><Price value={total} /></div>
        <button className="rounded-xl bg-brand px-6 py-3 text-sm font-bold text-snow disabled:opacity-50" onClick={() => add(true)} disabled={!variant || !inStock}>Buy now</button>
      </div>
    </div>
  );
}

function TrustPill({ icon, text }: { icon: React.ReactNode; text: string }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-pill px-3 py-1.5 text-xs font-medium text-zinc-200">{icon}{text}</span>;
}

/** Reviews of this product (reuses the public feed; the full-width row component is for the homepage). */
function ReviewsList({ productId }: { productId: string }) {
  return <div className="-mx-4"><CustomerReviewsRow productId={productId} limit={20} /></div>;
}
