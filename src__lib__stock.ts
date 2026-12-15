'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

export type Level = { units: number | null; in_stock: boolean; low: boolean };
export type Levels = Record<string, Level>;

let cache: Levels | null = null;
let at = 0;
let inflight: Promise<Levels> | null = null;

async function fetchLevels(): Promise<Levels> {
  const sb = supabaseBrowser();
  const m: Levels = {};
  const a = await sb.rpc('variant_stock_levels');
  if (!a.error && a.data) {
    for (const r of a.data as { variant_id: string; units: number | null; in_stock: boolean; low: boolean }[]) m[r.variant_id] = { units: r.units, in_stock: r.in_stock, low: r.low };
    return m;
  }
  // Migration 013 not run yet: fall back to the old yes/no answer.
  const b = await sb.rpc('public_stock');
  for (const r of ((b.data as { variant_id: string; in_stock: boolean }[]) ?? [])) m[r.variant_id] = { units: null, in_stock: r.in_stock, low: false };
  return m;
}

/** Live stock for every option: units left (null = no limit), in stock, and "low" (only a few left). Refreshes every minute. */
export function useStockLevels(): Levels {
  const [levels, setLevels] = useState<Levels>(cache ?? {});
  useEffect(() => {
    let live = true;
    const run = () => {
      if (cache && Date.now() - at < 20_000) return setLevels(cache);
      inflight = inflight ?? fetchLevels().finally(() => { inflight = null; });
      inflight.then((m) => { cache = m; at = Date.now(); if (live) setLevels(m); });
    };
    run();
    const t = setInterval(run, 60_000);
    return () => { live = false; clearInterval(t); };
  }, []);
  return levels;
}
