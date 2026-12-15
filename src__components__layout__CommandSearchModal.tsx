'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CornerDownLeft, Search, Zap } from 'lucide-react';
import { Price } from '@/components/ui';
import { hasInstant, minPrice, useCatalog } from '@/lib/catalog';
import { useUi } from '@/lib/ui';

/** Cmd/Ctrl+K or "/" live search across products and variant names (debounced, arrow-key navigable). */
export function CommandSearchModal() {
  const { searchOpen, setSearchOpen } = useUi();
  const router = useRouter();
  const products = useCatalog();
  const [raw, setRaw] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setSearchOpen(true); }
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSearchOpen]);

  useEffect(() => { if (searchOpen) { setRaw(''); setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 30); } }, [searchOpen]);
  useEffect(() => { const t = setTimeout(() => { setQ(raw.trim().toLowerCase()); setSel(0); }, 150); return () => clearTimeout(t); }, [raw]);

  const results = useMemo(() => {
    if (!products) return [];
    const list = q
      ? products.filter((p) => `${p.title} ${p.category} ${p.game_tag ?? ''} ${p.product_variants.map((v) => v.name).join(' ')}`.toLowerCase().includes(q))
      : products.filter((p) => p.is_trending).concat(products.filter((p) => !p.is_trending)).slice(0, 6);
    return list.slice(0, 8);
  }, [products, q]);

  if (!searchOpen) return null;
  const go = (slug: string) => { setSearchOpen(false); router.push(`/product/${slug}`); };

  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center bg-black/70 p-4 pt-[12vh]" onMouseDown={() => setSearchOpen(false)} role="dialog" aria-modal aria-label="Search products">
      <div onMouseDown={(e) => e.stopPropagation()} className="w-full max-w-xl animate-pop overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-4">
          <Search className="h-5 w-5 text-zinc-500" />
          <input ref={input} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Search games, gift cards, AI tools…"
            className="h-14 flex-1 bg-transparent text-base text-white placeholder:text-zinc-500 focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === 'Enter' && results[sel]) go(results[sel].slug);
            }} />
          <kbd className="hidden rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-zinc-500 sm:block">ESC</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {products === null && <li className="px-3 py-6 text-center text-sm text-zinc-500">Loading…</li>}
          {products !== null && results.length === 0 && <li className="px-3 py-6 text-center text-sm text-zinc-500">No products match “{raw}”.</li>}
          {!q && results.length > 0 && <li className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Popular</li>}
          {results.map((p, i) => (
            <li key={p.id}>
              <button onMouseEnter={() => setSel(i)} onClick={() => go(p.slug)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${i === sel ? 'bg-hover' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{p.title}</p>
                  <p className="truncate text-xs text-gray-400">{p.category}</p>
                </div>
                {hasInstant(p) && <span className="inline-flex items-center gap-0.5 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold text-canvas"><Zap className="h-2.5 w-2.5" />Instant</span>}
                <Price value={minPrice(p)} size="sm" />
                {i === sel && <CornerDownLeft className="h-3.5 w-3.5 text-zinc-500" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
