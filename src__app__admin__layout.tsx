'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Bot, LayoutTemplate, LifeBuoy, Shapes, Package, Receipt, ScrollText, Settings, Tag, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Skeleton } from '@/components/ui';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/admin', label: 'Overview', icon: BarChart3, exact: true },
  { href: '/admin/orders', label: 'Orders', icon: Receipt },
  { href: '/admin/tickets', label: 'Tickets', icon: LifeBuoy },
  { href: '/admin/inventory', label: 'Inventory', icon: Package, adminOnly: true },
  { href: '/admin/storefront', label: 'Storefront', icon: LayoutTemplate },
  { href: '/admin/categories', label: 'Categories', icon: Shapes, adminOnly: true },
  { href: '/admin/promos', label: 'Promos', icon: Tag, adminOnly: true },
  { href: '/admin/discord', label: 'Discord', icon: Bot, adminOnly: true },
  { href: '/admin/users', label: 'Users', icon: Users, adminOnly: true },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText, adminOnly: true },
  { href: '/admin/settings', label: 'Settings', icon: Settings, adminOnly: true },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { isStaff, isAdmin, loading } = useAuth();
  if (loading) return <div className="page"><Skeleton className="h-64" /></div>;
  if (!isStaff) return <div className="page"><p className="card p-6 text-center text-zinc-400">Staff access only.</p></div>;

  const nav = NAV.filter((n) => !n.adminOnly || isAdmin);
  const current = NAV.find((n) => (n.exact ? path === n.href : path.startsWith(n.href)));
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-5 md:flex-row md:py-8">
      <nav className="scrollbar-none flex gap-1 overflow-x-auto md:w-52 md:shrink-0 md:flex-col" aria-label="Admin">
        {nav.map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? path === href : path.startsWith(href);
          return (
            <Link key={href} href={href}
              className={cn('flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition',
                active ? 'bg-brand/15 text-brand-soft' : 'text-zinc-400 hover:bg-hover hover:text-zinc-100')}>
              <Icon className="h-4 w-4" />{label}
            </Link>
          );
        })}
      </nav>
      <section className="min-w-0 flex-1">
        {current?.adminOnly && !isAdmin ? <p className="card p-6 text-center text-zinc-400">Admin access only.</p> : children}
      </section>
    </div>
  );
}
