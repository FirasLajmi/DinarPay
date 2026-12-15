'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { PublicStoreInfo } from '@/lib/types';

let cache: PublicStoreInfo | null = null;
let inflight: Promise<void> | null = null;

function load() {
  if (!inflight) {
    inflight = (async () => {
      const { data } = await supabaseBrowser().rpc('public_store_info');
      if (data) cache = data as PublicStoreInfo;
    })().finally(() => { inflight = null; });
  }
  return inflight;
}

/** Store name, tagline, contact links and footer text set in Admin → Settings. */
export function useStoreInfo(): PublicStoreInfo | null {
  const [info, setInfo] = useState<PublicStoreInfo | null>(cache);
  useEffect(() => {
    let live = true;
    load().then(() => { if (live) setInfo(cache); });
    return () => { live = false; };
  }, []);
  return info;
}
