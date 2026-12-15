'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ProductCard, ProductCardSkeleton } from '@/components/storefront/ProductCard';
import type { Product } from '@/lib/types';

/** Horizontally scrolling product row: 5 columns on desktop, snap-scrolling on touch, floating scroll buttons. */
export function ProductCarouselRow({ title, products, href }: { title: string; products: Product[] | null; href?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 24);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    measure();
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, products]);

  const scroll = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: 'smooth' });
  if (products && products.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-7 md:px-10 md:py-9">
      <div className="mb-4 flex items-end justify-between">
        <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">{title}</h2>
        {href && <Link href={href} className="text-sm font-medium text-zinc-400 transition hover:text-brand">View all</Link>}
      </div>
      <div className="group/row relative">
        <div ref={track} onScroll={measure} className="scrollbar-none -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 md:-mx-10 md:scroll-px-10 md:gap-4 md:px-10">
          {products === null
            ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="w-[46%] shrink-0 sm:w-[30%] lg:w-[calc(20%-13px)]"><ProductCardSkeleton /></div>)
            : products.map((p) => (
                <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[30%] lg:w-[calc(20%-13px)]"><ProductCard product={p} /></div>
              ))}
        </div>
        {canPrev && (
          <button onClick={() => scroll(-1)} aria-label="Scroll left"
            className="absolute -left-3 top-[34%] z-10 hidden h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-white transition hover:border-brand/50 md:flex"><ChevronLeft className="h-5 w-5" /></button>
        )}
        {canNext && (
          <button onClick={() => scroll(1)} aria-label="Scroll right"
            className="absolute -right-3 top-[34%] z-10 hidden h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-white transition hover:border-brand/50 md:flex"><ChevronRight className="h-5 w-5" /></button>
        )}
      </div>
    </section>
  );
}
