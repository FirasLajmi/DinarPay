'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LogIn, LogOut, Menu, Search, ShieldCheck, ShoppingCart, X, Zap } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Price } from '@/components/ui';
import { CoverArt } from '@/components/storefront/CoverArt';
import { useCategories } from '@/lib/useCategories';
import { hasInstant, minPrice, useCatalog } from '@/lib/catalog';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useUi } from '@/lib/ui';
import { cn } from '@/lib/utils';
import type { Product } from '@/lib/types';


function Thumb({ product }: { product: Product }) {
  return (
    <div className="relative aspect-[16/10] w-20 shrink-0 overflow-hidden rounded-lg">
      {product.image_url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={product.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
        : <CoverArt title={product.title} category={product.category} tag={product.game_tag} className="h-full w-full" wordmark={false} />}
    </div>
  );
}

export function Navbar() {
  const CATEGORIES = useCategories();
  const pillCats = CATEGORIES;
  const path = usePathname();
  const { user, profile, isAdmin, signOut } = useAuth();
  const { count } = useCart();
  const { setCartOpen, setSearchOpen } = useUi();
  const products = useCatalog();
  const [open, setOpen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => { setOpen(null); setDrawer(false); }, [path]);

  const show = (slug: string) => { clearTimeout(closeTimer.current); setOpen(slug); };
  const hideSoon = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setOpen(null), 120); };
  const username = profile?.username || profile?.email?.split('@')[0] || 'Account';

  return (
    <header className={cn('sticky top-0 z-40 h-20 border-b transition-colors duration-200', 'border-white/[0.06] bg-canvas/90 backdrop-blur-xl')}>
      <div className="mx-auto flex h-full max-w-7xl items-center gap-3 px-4 md:px-10">
        <button className="rounded-full p-2 text-zinc-300 hover:bg-pill lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
        <Logo />

        {/* floating glass pill */}
        <nav className="relative mx-auto hidden items-center gap-1 rounded-full border border-white/10 bg-pill p-1.5 pl-5 lg:flex" aria-label="Categories" onMouseLeave={hideSoon}>
          {pillCats.map((c) => {
            const hasMenu = true;
            const active = open === c.slug;
            return (
              <div key={c.slug} className="relative" onMouseEnter={() => show(c.slug)}>
                <Link href={`/category/${c.slug}`} onClick={() => setOpen(null)}
                  className={cn('flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-medium transition', active ? 'bg-white/10 text-white' : 'text-zinc-300 hover:text-white')}>
                  {c.name}{hasMenu && <ChevronDown className={cn('h-3.5 w-3.5 transition', active && 'rotate-180')} />}
                </Link>
              </div>
            );
          })}
          <button onClick={() => setSearchOpen(true)} aria-label="Search (Ctrl+K)"
            className="ml-2 flex h-10 w-10 items-center justify-center rounded-full bg-brand text-canvas transition hover:bg-brand-hover"><Search className="h-[18px] w-[18px]" /></button>

          {open && (
            <MegaMenu slug={open} products={products} onEnter={() => show(open)} onClose={() => setOpen(null)} />
          )}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <button onClick={() => setSearchOpen(true)} aria-label="Search" className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-canvas lg:hidden"><Search className="h-[18px] w-[18px]" /></button>
          {isAdmin && (
            <Link href="/admin" className="flex items-center gap-2 rounded-full border border-emerald/40 bg-emerald/10 px-3.5 py-2.5 text-sm font-semibold text-emerald transition hover:bg-emerald/20">
              <ShieldCheck className="h-4 w-4" /><span>Admin</span>
            </Link>
          )}
          {user ? (
            <Link href="/dashboard" className="hidden items-center gap-2 rounded-full border border-white/10 bg-pill py-1.5 pl-1.5 pr-4 text-sm font-medium text-white hover:bg-hover sm:flex">
              <Avatar name={username} src={profile?.discord_avatar} />
              <span className="max-w-[90px] truncate">{username}</span>
              <span aria-hidden className="text-zinc-600">·</span>
              <Price value={profile?.wallet_balance_tnd ?? 0} size="sm" />
            </Link>
          ) : (
            <Link href="/auth" className="hidden items-center gap-2 rounded-full border border-white/10 bg-pill px-4 py-2.5 text-sm font-medium text-white hover:bg-hover sm:flex"><LogIn className="h-4 w-4" />Login</Link>
          )}
          <button onClick={() => setCartOpen(true)} aria-label={`Cart (${count} items)`}
            className="relative flex items-center gap-2 rounded-full border border-white/10 bg-pill px-3.5 py-2.5 text-sm font-medium text-white hover:bg-hover">
            <ShoppingCart className="h-4 w-4" /><span className="hidden sm:inline">Cart</span>
            {count > 0 && <span className="num flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-extrabold text-canvas">{count}</span>}
          </button>
        </div>
      </div>

      {/* mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal aria-label="Menu">
          <div className="absolute inset-0 bg-black/70" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs animate-pop flex-col gap-1 overflow-y-auto border-r border-white/10 bg-surface p-4">
            <div className="mb-3 flex items-center justify-between"><Logo /><button onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded-full p-2 hover:bg-hover"><X className="h-5 w-5" /></button></div>
            {user ? (
              <Link href="/dashboard" className="mb-2 flex items-center gap-3 rounded-xl border border-white/10 bg-pill p-3">
                <Avatar name={username} src={profile?.discord_avatar} />
                <div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{username}</p><Price value={profile?.wallet_balance_tnd ?? 0} size="sm" /></div>
              </Link>
            ) : (
              <Link href="/auth" className="btn-primary mb-2"><LogIn className="h-4 w-4" />Login / Sign up</Link>
            )}
            {CATEGORIES.map((c) => { const Icon = c.icon; return (
              <Link key={c.slug} href={`/category/${c.slug}`} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-zinc-200 hover:bg-hover">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }}><Icon className="h-4 w-4 text-snow" /></span>{c.name}
              </Link>
            ); })}
            <Link href="/custom-usd" className="rounded-xl px-3 py-3 text-sm font-medium text-zinc-200 hover:bg-hover">Custom USD request</Link>
            <Link href="/shop" className="rounded-xl px-3 py-3 text-sm font-medium text-zinc-200 hover:bg-hover">All products</Link>
            {isAdmin && <Link href="/admin" className="rounded-xl px-3 py-3 text-sm font-medium text-emerald hover:bg-hover">Admin panel</Link>}
            {user && <button onClick={signOut} className="mt-auto flex items-center gap-2 rounded-xl px-3 py-3 text-sm text-zinc-400 hover:bg-hover"><LogOut className="h-4 w-4" />Sign out</button>}
          </aside>
        </div>
      )}
    </header>
  );
}

function Avatar({ name, src }: { name: string; src?: string | null }) {
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
    : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-extrabold text-canvas">{name.slice(0, 1).toUpperCase()}</span>;
}

function MegaMenu({ slug, products, onEnter, onClose }: { slug: string; products: Product[] | null; onEnter: () => void; onClose: () => void }) {
  const CATEGORIES = useCategories();
  const cat = CATEGORIES.find((c) => c.slug === slug);
  if (!cat) return null;
  const items = (products ?? []).filter((p) => p.category === cat.name)
    .sort((a, b) => Number(b.is_trending) - Number(a.is_trending) || b.review_count - a.review_count).slice(0, 4);
  return (
    <div onMouseEnter={onEnter} className="absolute left-1/2 top-full z-50 mt-3 w-[560px] -translate-x-1/2 animate-pop rounded-2xl border border-white/10 bg-surface p-4 shadow-2xl">
      {products === null ? (
        <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-16" />)}</div>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">Products for {cat.name} are coming soon.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {items.map((p) => (
            <Link key={p.id} href={`/product/${p.slug}`} onClick={onClose} className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-hover">
              <Thumb product={p} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{p.title}</p>
                <div className="mt-1 flex items-center gap-2">
                  {hasInstant(p) && <span className="inline-flex items-center gap-0.5 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold text-canvas"><Zap className="h-2.5 w-2.5" />Instant</span>}
                  <Price value={minPrice(p)} size="sm" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      <Link href={`/category/${cat.slug}`} onClick={onClose} className="mt-3 block rounded-xl border border-white/10 py-2 text-center text-sm font-semibold text-brand transition hover:bg-hover">View all {cat.name} &gt;</Link>
    </div>
  );
}
