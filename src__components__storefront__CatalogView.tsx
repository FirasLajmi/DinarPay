'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, SlidersHorizontal, Zap } from 'lucide-react';
import { ProductCard, ProductCardSkeleton } from '@/components/storefront/ProductCard';
import { Empty, Price } from '@/components/ui';
import { useCategories } from '@/lib/useCategories';
import { hasInstant, minPrice, useCatalog } from '@/lib/catalog';
import { cn } from '@/lib/utils';

type Sort = 'popular' | 'lowest' | 'rated';

/** Shared by /shop and /category/[slug]: category pills, filter bar, sort, 5-column grid. */
export function CatalogView({ category, title, subtitle }: { category?: string; title: string; subtitle?: string }) {
  const products = useCatalog();
  const CATEGORIES = useCategories();
  const [q, setQ] = useState('');
  const [instantOnly, setInstantOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>('popular');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get('sort');
    if (s === 'popular' || s === 'lowest' || s === 'rated') setSort(s);
  }, []);

  const scoped = useMemo(() => (products ?? []).filter((p) => !category || p.category === category), [products, category]);
  const ceiling = useMemo(() => (scoped.length ? Math.ceil(Math.max(...scoped.map((p) => Math.max(...p.product_variants.map((v) => Number(v.price_tnd)), 0)))) : 500), [scoped]);
  const cap = maxPrice ?? ceiling;

  const shown = useMemo(() => {
    const list = scoped.filter((p) => {
      if (q && !`${p.title} ${p.game_tag ?? ''}`.toLowerCase().includes(q.toLowerCase())) return false;
      if (instantOnly && !hasInstant(p)) return false;
      return minPrice(p) <= cap;
    });
    return list.sort((a, b) => {
      if (sort === 'lowest') return minPrice(a) - minPrice(b);
      if (sort === 'rated') return Number(b.rating_avg) - Number(a.rating_avg) || b.review_count - a.review_count;
      return Number(b.is_trending) - Number(a.is_trending) || b.review_count - a.review_count || a.title.localeCompare(b.title);
    });
  }, [scoped, q, instantOnly, cap, sort]);

  const pill = (active: boolean) => cn('whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition',
    active ? 'border-brand bg-brand text-canvas' : 'border-white/10 bg-pill text-zinc-300 hover:bg-hover');

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-10 md:py-9">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-gray-400">{subtitle}</p>}

      <div className="scrollbar-none -mx-4 mt-5 flex gap-2 overflow-x-auto px-4">
        <Link href="/shop" className={pill(!category)}>All</Link>
        {CATEGORIES.map((c) => <Link key={c.slug} href={`/category/${c.slug}`} className={pill(category === c.name)}>{c.name}</Link>)}
      </div>

      <div className="mt-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input className="input !rounded-full !bg-pill pl-10" placeholder="Search in this list…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn-ghost !rounded-full md:hidden" onClick={() => setFiltersOpen((o) => !o)} aria-label="Filters"><SlidersHorizontal className="h-4 w-4" /></button>
      </div>

      <div className={cn('mt-3 gap-4 rounded-2xl border border-white/[0.07] bg-surface p-4 md:grid md:grid-cols-3 md:items-end', filtersOpen ? 'grid' : 'hidden')}>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-200">
          <input type="checkbox" className="h-4 w-4 accent-[#2B4C9B]" checked={instantOnly} onChange={(e) => setInstantOnly(e.target.checked)} />
          <Zap className="h-4 w-4 text-brand" />Instant delivery only
        </label>
        <div>
          <label className="label" htmlFor="price">Max price · <Price value={cap} size="sm" /></label>
          <input id="price" type="range" min={5} max={Math.max(ceiling, 10)} step={5} value={Math.min(cap, Math.max(ceiling, 10))} onChange={(e) => setMaxPrice(Number(e.target.value))} className="w-full accent-[#2B4C9B]" />
        </div>
        <div>
          <label className="label" htmlFor="sort">Sort by</label>
          <select id="sort" className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="popular">Popular</option>
            <option value="lowest">Lowest price</option>
            <option value="rated">Highest rated</option>
          </select>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
        {products === null && Array.from({ length: 10 }).map((_, i) => <ProductCardSkeleton key={i} />)}
        {shown.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
      {products !== null && shown.length === 0 && (
        <div className="mt-5"><Empty title="Nothing matches" text={scoped.length === 0 ? 'No products in this category yet.' : 'Try another price range or turn off the instant filter.'} /></div>
      )}
    </div>
  );
}
