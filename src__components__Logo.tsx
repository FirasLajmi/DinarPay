import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * Dinar Pay wordmark, rebuilt from the brand logo: bold geometric "DINAR" over a lighter "PAY",
 * centred, in the logo's royal blue (#2B4C9B). Pure text, so it stays sharp at any size.
 */
export function Logo({ variant = 'inline', className, href = '/' }: { variant?: 'inline' | 'stacked'; className?: string; href?: string | null }) {
  const big = variant === 'stacked';
  const mark = (
    <span className={cn('inline-flex flex-col items-center font-logo leading-[0.92] text-brand', className)}>
      <span className={cn('font-extrabold tracking-[-0.01em]', big ? 'text-6xl sm:text-8xl' : 'text-[26px]')}>DINAR</span>
      <span className={cn('font-medium', big ? 'text-5xl tracking-[0.02em] sm:text-7xl' : 'text-[21px] tracking-[0.03em]')}>PAY</span>
    </span>
  );
  if (!href) return mark;
  return (
    <Link href={href} aria-label="Dinar Pay home" className="inline-flex">
      {mark}
    </Link>
  );
}
