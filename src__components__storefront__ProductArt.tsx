import { CoverArt } from '@/components/storefront/CoverArt';
import { cn } from '@/lib/utils';
import type { Product } from '@/lib/types';

/**
 * The picture of a product. Three cases:
 *  - uploaded photo/banner  -> fills the frame
 *  - uploaded logo (image_fit = 'logo') -> shown whole, centred on a soft background, never cropped
 *  - nothing uploaded -> original generated cover with the product name
 */
export function ProductArt({ product, className, imgClassName }: { product: Pick<Product, 'title' | 'category' | 'game_tag' | 'image_url' | 'image_fit'>; className?: string; imgClassName?: string }) {
  if (!product.image_url) return <CoverArt title={product.title} category={product.category} tag={product.game_tag} className={cn('h-full w-full', className)} />;
  if (product.image_fit === 'logo') {
    return (
      <div className={cn('flex h-full w-full items-center justify-center bg-gradient-to-br from-snow via-hover to-pill p-[9%]', className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={product.image_url} alt={product.title} loading="lazy" decoding="async" className={cn('max-h-full max-w-full object-contain drop-shadow-sm', imgClassName)} />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={product.image_url} alt={product.title} loading="lazy" decoding="async" className={cn('h-full w-full object-cover', className, imgClassName)} />;
}
