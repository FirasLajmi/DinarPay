'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LifeBuoy, Store, User, Wallet } from 'lucide-react';
import { useUnreadTotal } from '@/lib/unread';
import { useStoreInfo } from '@/lib/useStoreInfo';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/', label: 'Home', icon: Home, exact: true },
  { href: '/shop', label: 'Shop', icon: Store },
  { href: '/dashboard/tickets', label: 'Tickets', icon: LifeBuoy },
  { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
  { href: '/dashboard', label: 'Account', icon: User, exact: true },
];

export function MobileBottomNav() {
  const path = usePathname();
  const { total } = useUnreadTotal();
  const info = useStoreInfo();
  const tabs = TABS.filter((t) => t.href !== '/dashboard/tickets' || info?.show_tickets === true);
  if (path.startsWith('/admin') || path.startsWith('/auth')) return null;
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.07] bg-canvas/95 backdrop-blur-xl lg:hidden" aria-label="Primary">
      <ul className={cn('grid', tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}>
        {tabs.map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? path === href : path.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} className={cn('relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold', active ? 'text-brand' : 'text-zinc-500')}>
                <Icon className="h-5 w-5" />{label}
                {href === '/dashboard/tickets' && total > 0 && (
                  <span className="num absolute right-[22%] top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blurple px-1 text-[10px] font-bold text-snow">{total}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
