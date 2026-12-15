import Link from 'next/link';
import { Star, Zap } from 'lucide-react';
import { Price } from '@/components/ui';
import { ProductArt } from '@/components/storefront/ProductArt';
import { minPrice } from '@/lib/catalog';
import { useStockLevels } from '@/lib/stock';
import { cn } from '@/lib/utils';
import type { Product } from '@/lib/types';

/** 16:10 artwork (uploaded image or category gradient), badge pill, rating (only when real reviews exist), lowest price. */
export function ProductCard({ product, className }: { product: Product; className?: string }) {
  const price = minPrice(product);
  const levels = useStockLevels();
  const known = product.product_variants.filter((v) => levels[v.id]);
  const soldOut = known.length > 0 && known.length === product.product_variants.length && known.every((v) => !levels[v.id].in_stock);
  const low = !soldOut && known.length > 0 && known.every((v) => !levels[v.id].in_stock || levels[v.id].low);
  return (
    <Link href={`/product/${product.slug}`}
      className={cn('group block overflow-hidden rounded-2xl border border-white/[0.07] bg-surface transition-colors duration-200 hover:border-white/20', className)}>
      <div className="relative aspect-[16/10] overflow-hidden">
        <ProductArt product={product} className={cn('transition duration-300 group-hover:scale-105', soldOut && 'opacity-50 grayscale')} />
        {soldOut && <span className="absolute left-2.5 top-2.5 rounded-full bg-crimson px-2.5 py-1 text-[11px] font-bold text-snow">Out of stock</span>}
        {low && <span className="absolute left-2.5 top-2.5 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-snow">Almost gone</span>}
        {product.badge_text && (
          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-canvas/80 px-2.5 py-1 text-[11px] font-semibold text-brand backdrop-blur">
            {product.badge_text === 'Instant' ? <Zap className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-brand" />}{product.badge_text}
          </span>
        )}
      </div>
      <div className="p-3.5">
        <h3 className="truncate font-display text-[15px] font-semibold leading-snug text-white transition-colors group-hover:text-brand">{product.title}</h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-zinc-400">
          {product.review_count > 0 && (
            <>
              <Star className="h-3.5 w-3.5 fill-brand text-brand" />
              <span className="num font-semibold text-zinc-200">{Number(product.rating_avg).toFixed(1)}</span>
              <span className="num">({product.review_count})</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span className="truncate">{product.category}</span>
        </p>
        <p className="mt-3.5 flex items-baseline gap-1.5 text-xs text-gray-400">{product.product_variants.length > 1 && <span>from</span>}<Price value={price} size="lg" className="!text-lg" /></p>
      </div>
    </Link>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="skeleton aspect-[16/10] rounded-none" />
      <div className="space-y-2 p-3.5"><div className="skeleton h-4 w-3/4" /><div className="skeleton h-3 w-1/2" /><div className="skeleton h-4 w-1/3" /></div>
    </div>
  );
}
