'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { Product } from '@/lib/types';

let cache: { at: number; products: Product[] } | null = null;
let inflight: Promise<Product[]> | null = null;
const TTL = 60_000;

async function fetchCatalog(): Promise<Product[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.products;
  if (!inflight) {
    inflight = (async () => {
      const sb = supabaseBrowser();
      let { data, error } = await sb.from('products').select('*, product_variants(*)').eq('is_active', true).order('sort_order').order('created_at');
      if (error) ({ data } = await sb.from('products').select('*, product_variants(*)').eq('is_active', true).order('created_at'));
      const products = ((data as Product[]) ?? []).map((p) => ({ ...p, product_variants: (p.product_variants ?? []).filter((v) => v.is_active) }));
      cache = { at: Date.now(), products };
      return products;
    })().finally(() => { inflight = null; });
  }
  return inflight;
}

/** Shared, cached active-product catalogue (null while loading). */
export function useCatalog() {
  const [products, setProducts] = useState<Product[] | null>(cache?.products ?? null);
  useEffect(() => {
    let alive = true;
    fetchCatalog().then((p) => alive && setProducts(p));
    return () => { alive = false; };
  }, []);
  return products;
}

export const minPrice = (p: Product) => (p.product_variants.length ? Math.min(...p.product_variants.map((v) => Number(v.price_tnd))) : 0);
export const hasInstant = (p: Product) => p.badge_text === 'Instant' || p.product_variants.some((v) => v.delivery_type === 'instant_key');
