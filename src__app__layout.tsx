import type { Metadata, Viewport } from 'next';
import { Inter, Montserrat, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/Providers';
import { SiteShell } from '@/components/SiteShell';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const montserrat = Montserrat({ subsets: ['latin'], weight: ['500', '600', '800'], variable: '--font-montserrat', display: 'swap' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--font-jakarta', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Dinar Pay — Digital marketplace in TND', template: '%s · Dinar Pay' },
  description: 'Game top-ups, gift cards, AI tools and streaming subscriptions. Pay in dinars with D17, Flouci, Sobflous or bank transfer.',
};
export const viewport: Viewport = { themeColor: '#F0EEEC', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} ${montserrat.variable}`}>
      <body className="min-h-screen font-sans">
        <Providers>
          <SiteShell>{children}</SiteShell>
        </Providers>
      </body>
    </html>
  );
}
