import { Cpu, Crown, Gamepad2, Gift, Globe, Heart, Music, Package, PlayCircle, ShoppingBag, Smartphone, Sparkles, Star, Tv, Zap, type LucideIcon } from 'lucide-react';

export interface CategoryDef {
  slug: string;
  /** Matches products.category in the database. */
  name: string;
  tagline: string;
  from: string;
  to: string;
  icon: LucideIcon;
}

/** Icons an admin can pick for a category. */
export const ICONS: Record<string, LucideIcon> = {
  gamepad: Gamepad2, gift: Gift, play: PlayCircle, cpu: Cpu, crown: Crown, zap: Zap, tv: Tv, music: Music,
  bag: ShoppingBag, sparkles: Sparkles, star: Star, phone: Smartphone, globe: Globe, heart: Heart, package: Package,
};

export interface CategoryRow {
  slug: string; name: string; tagline: string | null; gradient_from: string; gradient_to: string; icon: string; sort_order: number; is_active: boolean;
}

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  { slug: 'games', name: 'Games', tagline: 'Game keys and in-game currency', from: '#5B5BD6', to: '#2E2A7A', icon: Gamepad2 },
  { slug: 'gift-cards', name: 'Gift Cards', tagline: 'Steam, PSN and more, delivered as keys', from: '#3B66D6', to: '#1B3374', icon: Gift },
  { slug: 'streaming', name: 'Streaming', tagline: 'Netflix, Spotify, Shahid and friends', from: '#0E8AA8', to: '#134E63', icon: PlayCircle },
  { slug: 'ai-tools', name: 'AI Tools', tagline: 'Claude, ChatGPT and other AI plans', from: '#4F86F0', to: '#23419B', icon: Cpu },
  { slug: 'subscriptions', name: 'Subscriptions', tagline: 'Discord Nitro and monthly plans', from: '#7C5CE0', to: '#40297F', icon: Crown },
  { slug: 'top-ups', name: 'Top ups', tagline: 'Valorant, League and USD top-ups', from: '#1E7FD8', to: '#124A86', icon: Zap },
];

/** Live list (filled from the database by useCategories; falls back to the defaults above). */
export let CATEGORIES: CategoryDef[] = DEFAULT_CATEGORIES;
export function setCategories(list: CategoryDef[]) { CATEGORIES = list; }
export function rowToCategory(r: CategoryRow): CategoryDef {
  return { slug: r.slug, name: r.name, tagline: r.tagline ?? '', from: r.gradient_from, to: r.gradient_to, icon: ICONS[r.icon] ?? Gamepad2 };
}

export const categoryBySlug = (slug: string) => CATEGORIES.find((c) => c.slug === slug);
export const categoryByName = (name: string) => CATEGORIES.find((c) => c.name === name);

/** Gradient + icon fallback for products that have no uploaded artwork. */
export function artFor(category: string): { from: string; to: string; icon: LucideIcon } {
  const c = categoryByName(category);
  return c ? { from: c.from, to: c.to, icon: c.icon } : { from: '#3B66D6', to: '#1B3374', icon: Gamepad2 };
}
