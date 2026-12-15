import { BadgeDollarSign, Bot, Crosshair, Film, Gamepad2, Gift, MessageCircle, Music2, PlayCircle, Sparkles, Swords, Tv, Zap, type LucideIcon } from 'lucide-react';
import { artFor } from '@/lib/categories';
import { cn } from '@/lib/utils';

/** Stable pseudo-random numbers from a string, so each product always gets the same artwork. */
function seeded(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
}

/** Generic, brand-neutral symbol per product type (no third-party logos). */
export function iconFor(title: string, category: string, tag?: string | null): LucideIcon {
  const t = `${title} ${tag ?? ''}`.toLowerCase();
  if (/valorant|riot/.test(t)) return Crosshair;
  if (/league|lol|rp\b/.test(t)) return Swords;
  if (/steam|psn|playstation|xbox|nintendo|game/.test(t)) return Gamepad2;
  if (/discord|nitro/.test(t)) return MessageCircle;
  if (/usd|dollar|paypal/.test(t)) return BadgeDollarSign;
  if (/claude|chatgpt|gpt|gemini|copilot|\bai\b/.test(t)) return /claude|chatgpt|gpt/.test(t) ? Sparkles : Bot;
  if (/spotify|music|deezer/.test(t)) return Music2;
  if (/netflix|prime|disney|film|movie/.test(t)) return Film;
  if (/shahid|tv|stream/.test(t)) return Tv;
  if (/gift|card/.test(t)) return Gift;
  if (category === 'Streaming') return PlayCircle;
  if (category === 'AI Tools') return Sparkles;
  if (category === 'Top ups') return Zap;
  return Gamepad2;
}

/**
 * Original cover art: layered gradient, soft circles, diagonal bands and a fine grid, with one large
 * frosted symbol. Deterministic per product, so every card looks designed even with no uploaded photo.
 */
/** Split a product name into at most two short lines for the cover. */
function wrapTitle(title: string): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > 11) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, 2);
  if (lines.length > 2) out[1] = out[1].slice(0, 12) + '…';
  return out.map((l) => (l.length > 14 ? l.slice(0, 13) + '…' : l));
}

export function CoverArt({ title, category, tag, className, label, wordmark = true }: { title: string; category: string; tag?: string | null; className?: string; label?: boolean; wordmark?: boolean }) {
  const art = artFor(category);
  const Icon = iconFor(title, category, tag);
  const r = seeded(`${title}|${category}`);
  const id = `c${Math.floor(r() * 1e8)}`;
  const circles = Array.from({ length: 3 }, () => ({ cx: r() * 160, cy: r() * 100, r: 24 + r() * 40, o: 0.1 + r() * 0.16 }));
  const angle = Math.round(-30 + r() * 60);
  const bandX = 30 + r() * 100;
  const showName = wordmark && !label && title.trim().length > 0;
  const lines = showName ? wrapTitle(title) : [];
  const longest = Math.max(0, ...lines.map((l) => l.length));
  const fontSize = longest > 11 ? 9.5 : longest > 9 ? 11 : 12.5;
  const baseY = lines.length === 2 ? 74 : 80;

  return (
    <div className={cn('relative isolate overflow-hidden', className)} aria-hidden>
      <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={art.from} /><stop offset="1" stopColor={art.to} /></linearGradient>
          <radialGradient id={`${id}s`} cx="0.25" cy="0.15" r="0.9"><stop offset="0" stopColor="#fff" stopOpacity="0.38" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
          <pattern id={`${id}p`} width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#fff" strokeOpacity="0.07" strokeWidth="0.5" /></pattern>
        </defs>
        <rect width="160" height="100" fill={`url(#${id}g)`} />
        <rect width="160" height="100" fill={`url(#${id}p)`} />
        {circles.map((c, i) => <circle key={i} cx={c.cx} cy={c.cy} r={c.r} fill="#fff" fillOpacity={c.o} />)}
        <g transform={`rotate(${angle} 80 50)`}>
          <rect x={bandX - 60} y="-40" width="26" height="190" fill="#fff" fillOpacity="0.09" />
          <rect x={bandX - 22} y="-40" width="8" height="190" fill="#fff" fillOpacity="0.12" />
        </g>
        <rect width="160" height="100" fill={`url(#${id}s)`} />
        {showName && (
          <g textAnchor="middle" fontFamily="var(--font-jakarta), Inter, system-ui, sans-serif" fontWeight="800" fill="#fff" style={{ letterSpacing: '-0.01em' }}>
            {lines.map((l, i) => <text key={i} x="80" y={baseY + i * (fontSize + 3)} fontSize={fontSize} stroke="rgba(8,16,40,0.35)" strokeWidth="2.2" paintOrder="stroke" strokeLinejoin="round">{l}</text>)}
          </g>
        )}
      </svg>
      <div className={cn('absolute inset-0 flex justify-center', showName ? 'items-start pt-[13%]' : 'items-center')}>
        <span className="flex h-[32%] aspect-square items-center justify-center rounded-[28%] border border-white/30 bg-white/15 shadow-xl shadow-black/20 backdrop-blur-sm">
          <Icon className="h-1/2 w-1/2 text-snow" strokeWidth={1.75} />
        </span>
      </div>
      {label && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent px-4 pb-3 pt-10 font-display text-lg font-bold text-snow">{title}</span>}
    </div>
  );
}
