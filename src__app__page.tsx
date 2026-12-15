import { HeroCarousel, type HeroProductInfo } from '@/components/storefront/HeroCarousel';
import { ProductCarouselRow } from '@/components/storefront/ProductCarouselRow';
import { CategoryGradientGrid } from '@/components/storefront/CategoryGradientGrid';
import { CustomerReviewsRow } from '@/components/storefront/CustomerReviewsRow';
import { supabaseServer } from '@/lib/supabase/server';
import { DEFAULT_CATEGORIES } from '@/lib/categories';
import type { HeroSlide, Product } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const sb = supabaseServer();
  const [{ data: slides }, first, { data: cats }] = await Promise.all([
    sb.from('hero_slides').select('*').eq('is_active', true).order('sort_order'),
    sb.from('products').select('*, product_variants(*)').eq('is_active', true).order('sort_order').order('created_at'),
    sb.from('categories').select('slug, name').eq('is_active', true).order('sort_order'),
  ]);
  // Before migration 004 the sort_order column does not exist: fall back to creation order.
  const { data: prods } = first.error ? await sb.from('products').select('*, product_variants(*)').eq('is_active', true).order('created_at') : first;
  const catList: { slug: string; name: string }[] = cats && cats.length ? cats : DEFAULT_CATEGORIES.map((c) => ({ slug: c.slug, name: c.name }));
  const products = ((prods as Product[]) ?? []).map((p) => ({ ...p, product_variants: (p.product_variants ?? []).filter((v) => v.is_active) }));
  const info: Record<string, HeroProductInfo> = {};
  for (const p of products) {
    info[p.id] = {
      title: p.title, category: p.category, image_url: p.image_url,
      minPrice: p.product_variants.length ? Math.min(...p.product_variants.map((v) => Number(v.price_tnd))) : 0,
    };
  }
  const byCat = (c: string) => products.filter((p) => p.category === c);
  const trending = products.filter((p) => p.is_trending);

  return (
    <>
      <HeroCarousel slides={(slides as HeroSlide[]) ?? []} products={info} />
      <ProductCarouselRow title="Trending this week" products={trending} href="/shop?sort=popular" />
      {catList.slice(0, 5).map((c) => <ProductCarouselRow key={c.slug} title={c.name} products={byCat(c.name)} href={`/category/${c.slug}`} />)}
      <CategoryGradientGrid products={products} />
      <CustomerReviewsRow />
    </>
  );
}
