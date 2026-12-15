'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ActiveOrderBar } from '@/components/ActiveOrderBar';
import { cn } from '@/lib/utils';
import { useStoreInfo } from '@/lib/useStoreInfo';

const TABS = [
  { href: '/dashboard', label: 'Overview', exact: true },
  { href: '/dashboard/orders', label: 'Orders' },
  { href: '/dashboard/wallet', label: 'Wallet' },
  { href: '/dashboard/tickets', label: 'Tickets' },
  { href: '/dashboard/referrals', label: 'Referrals' },
  { href: '/dashboard/connections', label: 'Connections' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const info = useStoreInfo();
  return (
    <div className="page">
      <nav className="scrollbar-none -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-white/[0.07] px-4" aria-label="Dashboard">
        {TABS.filter((t) => t.href !== '/dashboard/tickets' || info?.show_tickets === true).map((t) => {
          const active = t.exact ? path === t.href : path.startsWith(t.href);
          return (
            <Link key={t.href} href={t.href}
              className={cn('whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition',
                active ? 'border-brand text-white' : 'border-transparent text-zinc-400 hover:text-zinc-100')}>
              {t.label}
            </Link>
          );
        })}
      </nav>
      <ActiveOrderBar />
      {children}
    </div>
  );
}
