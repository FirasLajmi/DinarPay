'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useCategories } from '@/lib/useCategories';
import type { Product } from '@/lib/types';

/** White tiles; each category keeps its own colour only on the icon chip. */
export function CategoryGradientGrid({ products }: { products: Product[] | null }) {
  const CATEGORIES = useCategories();
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 md:px-10 md:py-14">
      <h2 className="mb-6 font-display text-2xl font-extrabold tracking-tight text-white">Browse by category</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        {CATEGORIES.map((c) => {
          const Icon = c.icon;
          const n = products ? products.filter((p) => p.category === c.name).length : null;
          return (
            <Link key={c.slug} href={`/category/${c.slug}`}
              className="group flex h-32 flex-col justify-between rounded-2xl border border-line bg-surface p-4 transition duration-200 hover:border-brand/40 hover:shadow-lg hover:shadow-brand/10 md:h-36 md:p-5">
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }}><Icon className="h-5 w-5 text-snow" /></span>
                <ArrowUpRight className="h-4 w-4 text-zinc-600 transition group-hover:text-brand" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-white">{c.name}</h3>
                <p className="num text-xs text-zinc-400">{n === null ? ' ' : `${n} ${n === 1 ? 'product' : 'products'}`}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
