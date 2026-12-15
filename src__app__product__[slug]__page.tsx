import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { supabaseServer } from '@/lib/supabase/server';
import { ProductDetailView } from '@/components/product/ProductDetailView';
import type { Product } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function load(slug: string) {
  const { data } = await supabaseServer().from('products').select('*, product_variants(*)').eq('slug', slug).eq('is_active', true).maybeSingle();
  return data as Product | null;
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const p = await load(params.slug);
  return { title: p?.title ?? 'Product', description: p?.description ?? undefined };
}

export default async function ProductPage({ params }: { params: { slug: string } }) {
  const product = await load(params.slug);
  if (!product) notFound();
  return <ProductDetailView product={product} />;
}
