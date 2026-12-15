'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Gauge, Globe, Headset, KeyRound, ShieldCheck, Sparkles, Wallet, Zap, type LucideIcon } from 'lucide-react';
import { CoverArt } from '@/components/storefront/CoverArt';
import { cn } from '@/lib/utils';
import type { HeroSlide } from '@/lib/types';

const ICONS: Record<string, LucideIcon> = { gauge: Gauge, zap: Zap, wallet: Wallet, headset: Headset, shield: ShieldCheck, key: KeyRound, globe: Globe, sparkles: Sparkles };
const INTERVAL = 6500;

export interface HeroProductInfo { title: string; category: string; image_url: string | null; minPrice: number }

const sentence = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);

/** Relative luminance (0..1) of the average of two hex colours, to keep text readable on any admin-chosen gradient. */
function luminance(a: string, b: string) {
  const lin = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = (hex: string) => { const [r, g, bl] = lin(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  return (l(a) + l(b)) / 2;
}

/** One contained royal-blue panel: the single loud element of the page. Colours come from each slide. */
export function HeroCarousel({ slides, products }: { slides: HeroSlide[]; products: Record<string, HeroProductInfo> }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const n = slides.length;
  const go = useCallback((i: number) => setIndex(((i % n) + n) % n), [n]);

  useEffect(() => {
    if (paused || n < 2) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % n), INTERVAL);
    return () => clearTimeout(t);
  }, [paused, n, index]);

  if (n === 0) return null;
  const light = luminance(slides[index].gradient_from, slides[index].gradient_to) > 0.5;

  return (
    <section aria-roledescription="carousel" aria-label="Featured offers" tabIndex={0}
      className="mx-auto w-full max-w-7xl px-4 pt-4 outline-none md:px-10 md:pt-6"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') go(index + 1); if (e.key === 'ArrowLeft') go(index - 1); }}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
      }}>
      <div className="relative overflow-hidden rounded-[28px] shadow-xl shadow-brand/15 md:rounded-[36px]">
        <div className="flex transition-transform duration-700 ease-[cubic-bezier(.22,.8,.2,1)]" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map((s, i) => <Slide key={s.id} slide={s} product={s.product_id ? products[s.product_id] : undefined} active={i === index} />)}
        </div>

        {n > 1 && (
          <div className="absolute inset-x-0 bottom-5 z-20 flex items-center gap-3 px-6 md:bottom-7 md:px-14">
            <div className="flex flex-1 gap-2 md:flex-none">
              {slides.map((s, i) => (
                <button key={s.id} onClick={() => go(i)} aria-label={`Go to slide ${i + 1}`} aria-current={i === index} className="group relative h-6 flex-1 md:w-14 md:flex-none">
                  <span className={cn('absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full transition', light ? 'bg-canvas/40' : 'bg-snow/25')}>
                    {i === index && (
                      <span key={`${index}-${paused}`} className={cn('hero-progress absolute inset-y-0 left-0 w-full rounded-full', light ? 'bg-brand' : 'bg-snow')}
                        style={{ animationDuration: `${INTERVAL}ms`, animationPlayState: paused ? 'paused' : 'running' }} />
                    )}
                    {i < index && <span className={cn('absolute inset-0 rounded-full', light ? 'bg-brand/60' : 'bg-snow/70')} />}
                  </span>
                </button>
              ))}
            </div>
            <div className="ml-auto hidden gap-2 md:flex">
              {[[-1, ChevronLeft, 'Previous slide'], [1, ChevronRight, 'Next slide']].map(([d, Icon, label]) => {
                const I = Icon as LucideIcon;
                return (
                  <button key={label as string} onClick={() => go(index + (d as number))} aria-label={label as string}
                    className={cn('flex h-10 w-10 items-center justify-center rounded-full border transition', light ? 'border-brand/30 text-brand hover:bg-brand/10' : 'border-snow/30 text-snow hover:bg-snow/15')}><I className="h-5 w-5" /></button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Slide({ slide: s, product, active }: { slide: HeroSlide; product?: HeroProductInfo; active: boolean }) {
  const light = luminance(s.gradient_from, s.gradient_to) > 0.5;
  const ink = light ? 'text-brand' : 'text-snow';
  const soft = light ? 'text-brand/80' : 'text-snow/85';
  const artwork = s.artwork_url || product?.image_url || null;
  const tab = active ? 0 : -1;

  return (
    <div className="relative w-full shrink-0 overflow-hidden" role="group" aria-roledescription="slide" aria-hidden={!active}
      style={{ background: `linear-gradient(120deg, ${s.gradient_from}, ${s.gradient_to})` }}>
      <div className="pointer-events-none absolute -right-24 -top-32 h-[420px] w-[420px] rounded-full bg-snow/10" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 left-1/3 h-[380px] w-[380px] rounded-full bg-snow/[0.07]" aria-hidden />

      <div className="relative grid items-center gap-8 px-6 pb-20 pt-9 md:min-h-[440px] md:grid-cols-[1.15fr_0.85fr] md:gap-10 md:px-14 md:pb-24 md:pt-12">
        <div>
          <h2 className={cn('font-display text-[40px] font-extrabold leading-[1] tracking-[-0.03em] sm:text-5xl md:text-6xl', ink)}>
            {s.headline}
            {s.highlight_badge && (
              <span className={cn('ml-3 inline-block -translate-y-1 rounded-lg px-2.5 py-0.5 align-middle text-[0.42em] font-bold tracking-normal', light ? 'bg-brand text-snow' : 'bg-snow text-brand')}>{s.highlight_badge}</span>
            )}
          </h2>
          <p className={cn('mt-4 max-w-md text-base leading-relaxed md:text-lg', soft)}>{s.subtitle}</p>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link href={s.cta_href} tabIndex={tab}
              className={cn('inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-base font-bold transition', light ? 'bg-brand text-snow hover:bg-brand-hover' : 'bg-snow text-brand hover:bg-canvas')}>
              {sentence(s.cta_text)}<ArrowRight className="h-4 w-4" />
            </Link>
            {s.price_sticker_text ? (
              <span className={cn('inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold', light ? 'border-brand/30 text-brand' : 'border-snow/35 text-snow')}><Zap className="h-4 w-4" />{s.price_sticker_text}</span>
            ) : product ? (
              <p className={cn('num flex items-baseline gap-1.5', ink)}>
                <span className={cn('text-sm', soft)}>from</span>
                <span className="text-3xl font-extrabold tracking-tight">{product.minPrice.toFixed(2)}</span>
                <span className={cn('text-sm font-semibold', soft)}>TND</span>
              </p>
            ) : null}
          </div>

          {s.feature_pills.length > 0 && (
            <ul className={cn('mt-7 flex flex-wrap gap-x-5 gap-y-2.5 border-t pt-5', light ? 'border-brand/20' : 'border-snow/20')}>
              {s.feature_pills.slice(0, 4).map((f) => {
                const Icon = ICONS[f.icon] ?? BadgeCheck;
                return <li key={f.label} className={cn('flex items-center gap-2 text-sm', soft)}><Icon className="h-4 w-4" />{f.label}</li>;
              })}
            </ul>
          )}
        </div>

        <div className="hidden md:block">
          <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-snow/30 shadow-2xl shadow-black/25">
            {artwork ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={artwork} alt="" className="h-full w-full object-cover" />
            ) : (
              <CoverArt title={product?.title ?? s.headline} category={product?.category ?? ''} className="h-full w-full" label={Boolean(product)} wordmark={false} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
