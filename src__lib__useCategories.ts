'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { CATEGORIES, rowToCategory, setCategories, type CategoryDef, type CategoryRow } from '@/lib/categories';

let loaded = false;
let inflight: Promise<void> | null = null;

function load(force = false) {
  if (loaded && !force) return Promise.resolve();
  if (!inflight || force) {
    inflight = (async () => {
      const { data, error } = await supabaseBrowser().from('categories').select('*').eq('is_active', true).order('sort_order');
      // Before migration 004 is run the table does not exist: keep the built-in list.
      if (!error && data && data.length > 0) setCategories((data as CategoryRow[]).map(rowToCategory));
      loaded = true;
    })().finally(() => { inflight = null; });
  }
  return inflight;
}

/** Categories managed in Admin → Categories (instant fallback to built-in defaults). */
export function useCategories(): CategoryDef[] {
  const [list, setList] = useState<CategoryDef[]>(CATEGORIES);
  useEffect(() => {
    let live = true;
    load().then(() => { if (live) setList(CATEGORIES); });
    return () => { live = false; };
  }, []);
  return list;
}

export const refreshCategories = () => load(true);
