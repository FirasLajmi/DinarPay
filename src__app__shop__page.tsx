import { CatalogView } from '@/components/storefront/CatalogView';

export const metadata = { title: 'Shop' };

export default function ShopPage() {
  return <CatalogView title="Shop" subtitle="All prices in TND. Instant keys land in your vault right after payment is verified." />;
}
