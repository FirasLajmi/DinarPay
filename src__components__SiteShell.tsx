'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Wrench } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { CommandSearchModal } from '@/components/layout/CommandSearchModal';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { Footer } from '@/components/layout/Footer';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { FloatingDiscordWidget } from '@/components/support/FloatingDiscordWidget';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/lib/auth';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { PublicStoreInfo } from '@/lib/types';

export function SiteShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { isStaff, loading } = useAuth();
  const [info, setInfo] = useState<PublicStoreInfo | null>(null);

  useEffect(() => {
    supabaseBrowser().rpc('public_store_info').then(({ data }) => setInfo(data as PublicStoreInfo));
  }, [path]);

  const exempt = path.startsWith('/admin') || path.startsWith('/auth');
  if (info?.maintenance_mode && !isStaff && !exempt && !loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
        <Logo variant="stacked" href={null} />
        <div className="card max-w-md p-6">
          <Wrench className="mx-auto mb-3 h-8 w-8 text-brand-soft" />
          <h1 className="font-display text-xl font-bold">We&apos;ll be right back</h1>
          <p className="mt-2 text-sm text-zinc-400">Dinar Pay is in maintenance mode while we upgrade the store. Open orders and tickets are safe.</p>
        </div>
      </div>
    );
  }

  // Login/sign-up is a full-screen split layout without the storefront chrome.
  if (path.startsWith('/auth')) return <>{children}</>;

  return (
    <>
      {info?.announcement_banner && (
        <div className="bg-brand px-4 py-2 text-center text-xs font-semibold text-canvas md:text-sm">{info.announcement_banner}</div>
      )}
      <Navbar />
      <main className="pb-24 lg:pb-0">{children}</main>
      <Footer />
      <MobileBottomNav />
      <CommandSearchModal />
      <CartDrawer />
      <FloatingDiscordWidget />
    </>
  );
}
