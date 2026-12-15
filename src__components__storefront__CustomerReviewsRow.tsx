'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, MessageSquareQuote, Star } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { timeAgo } from '@/lib/utils';
import type { PublicReview } from '@/lib/types';

export function Stars({ value, className = 'h-4 w-4' }: { value: number; className?: string }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`${className} ${i <= value ? 'fill-brand text-brand' : 'text-zinc-700'}`} />)}
    </span>
  );
}

/** Real verified-purchase reviews only (served by the public_reviews RPC). Shows an honest empty state when there are none. */
export function CustomerReviewsRow({ productId, limit = 12 }: { productId?: string; limit?: number }) {
  const [reviews, setReviews] = useState<PublicReview[] | null>(null);
  useEffect(() => {
    supabaseBrowser().rpc('public_reviews', { p_product_id: productId ?? null, p_limit: limit, p_featured_first: true })
      .then(({ data }) => setReviews((data as PublicReview[]) ?? []));
  }, [productId, limit]);

  if (reviews === null) {
    return <section className="mx-auto w-full max-w-7xl px-4 py-5"><div className="skeleton h-32" /></section>;
  }
  if (reviews.length === 0) {
    if (productId) return null;
    return (
      <section className="mx-auto w-full max-w-7xl px-4 py-7 md:px-10 md:py-9">
        <h2 className="mb-4 font-display text-2xl font-extrabold text-white">Verified customer reviews</h2>
        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
          <MessageSquareQuote className="mx-auto h-8 w-8 text-zinc-600" />
          <p className="mt-2 text-sm text-zinc-400">No reviews yet. After your order is completed you can leave the first verified review from the product page.</p>
        </div>
      </section>
    );
  }
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-7 md:px-10 md:py-9">
      <h2 className="mb-4 font-display text-2xl font-extrabold tracking-tight text-white">Verified customer reviews</h2>
      <div className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 md:-mx-10 md:scroll-px-10 md:gap-4 md:px-10">
        {reviews.map((r) => (
          <article key={r.id} className="w-[82%] shrink-0 snap-start rounded-2xl border border-line bg-surface p-4 sm:w-[44%] lg:w-[calc(25%-12px)]">
            <Stars value={r.rating} />
            <p className="mt-2 line-clamp-4 text-sm text-zinc-300">{r.comment}</p>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-white">{r.buyer_name}<BadgeCheck className="h-3.5 w-3.5 text-emerald" aria-label="Verified purchase" /></span>
              <span className="text-zinc-500">{timeAgo(r.created_at)}</span>
            </div>
            <Link href={`/product/${r.product_slug}`} className="mt-1 block truncate text-xs text-zinc-500 hover:text-brand">{r.product_title}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}
