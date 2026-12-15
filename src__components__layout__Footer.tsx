'use client';

import Link from 'next/link';
import { Landmark, MessageCircle, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useCategories } from '@/lib/useCategories';
import { useStoreInfo } from '@/lib/useStoreInfo';

const PAY = [
  { label: 'D17', icon: Smartphone },
  { label: 'Flouci', icon: Wallet },
  { label: 'Sobflous', icon: Wallet },
  { label: 'Bank RIB', icon: Landmark },
];

export function Footer() {
  const CATEGORIES = useCategories();
  const info = useStoreInfo();
  const social = [['Instagram', info?.instagram], ['TikTok', info?.tiktok], ['Facebook', info?.facebook], ['Discord', info?.discord_invite], ['WhatsApp', info?.whatsapp ? `https://wa.me/${info.whatsapp.replace(/\D/g, '')}` : null]].filter((x): x is [string, string] => !!x[1]);
  return (
    <footer className="mt-10 hidden border-t border-white/[0.06] bg-canvas lg:block">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:px-10 md:grid-cols-[1.3fr_1fr_1fr_1.2fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-gray-400">{info?.tagline || 'Game top-ups, gift cards, AI tools and streaming plans. Paid in dinars, delivered fast.'}</p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-emerald"><ShieldCheck className="h-4 w-4" />Every payment is verified by our team</p>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-bold text-white">Categories</h3>
          <ul className="space-y-2 text-sm text-gray-400">
            {CATEGORIES.map((c) => <li key={c.slug}><Link href={`/category/${c.slug}`} className="hover:text-brand">{c.name}</Link></li>)}
          </ul>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-bold text-white">Account</h3>
          <ul className="space-y-2 text-sm text-gray-400">
            <li><Link href="/dashboard/orders" className="hover:text-brand">My orders</Link></li>
            <li><Link href="/dashboard/wallet" className="hover:text-brand">Wallet</Link></li>
            {info?.show_tickets === true && <li><Link href="/dashboard/tickets" className="hover:text-brand">Support tickets</Link></li>}
            <li><Link href="/custom-usd" className="hover:text-brand">Custom USD request</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-bold text-white">Pay in dinars</h3>
          <div className="flex flex-wrap gap-2">
            {PAY.map(({ label, icon: Icon }) => (
              <span key={label} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-pill px-3 py-1.5 text-xs font-semibold text-zinc-200"><Icon className="h-3.5 w-3.5 text-brand" />{label}</span>
            ))}
          </div>
          {social.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-400">
              {social.map(([label, href]) => <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="hover:text-brand">{label}</a>)}
            </div>
          )}
          {info?.support_email && <p className="mt-3 text-xs text-gray-400">Contact: <a href={`mailto:${info.support_email}`} className="hover:text-brand">{info.support_email}</a></p>}
          <Link href="/dashboard/connections" className="mt-4 inline-flex items-center gap-2 rounded-full bg-blurple px-4 py-2 text-sm font-semibold text-snow transition hover:bg-[#4752C4]"><MessageCircle className="h-4 w-4" />Link your Discord</Link>
        </div>
      </div>
      <p className="border-t border-white/[0.06] py-4 text-center text-xs text-gray-500">{info?.footer_text || `© ${new Date().getFullYear()} ${info?.store_name || 'Dinar Pay'} · Prices in TND`}</p>
    </footer>
  );
}
