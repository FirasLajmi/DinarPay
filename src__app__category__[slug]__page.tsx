import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CatalogView } from '@/components/storefront/CatalogView';
import { DEFAULT_CATEGORIES } from '@/lib/categories';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

async function find(slug: string): Promise<{ name: string; tagline: string } | null> {
  const { data, error } = await supabaseServer().from('categories').select('name, tagline').eq('slug', slug).eq('is_active', true).maybeSingle();
  if (!error) return data ? { name: data.name, tagline: data.tagline ?? '' } : null;
  // Migration 004 not run yet: use the built-in list.
  const d = DEFAULT_CATEGORIES.find((c) => c.slug === slug);
  return d ? { name: d.name, tagline: d.tagline } : null;
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  return { title: (await find(params.slug))?.name ?? 'Category' };
}

export default async function CategoryPage({ params }: { params: { slug: string } }) {
  const c = await find(params.slug);
  if (!c) notFound();
  return <CatalogView category={c.name} title={c.name} subtitle={c.tagline} />;
}
