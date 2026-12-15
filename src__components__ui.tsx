'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { cn, STATUS_LABELS } from '@/lib/utils';
import type { VipTier } from '@/lib/types';

/** Currency: bold tabular number + muted TND. */
export function Price({ value, className, size = 'md' }: { value: number | string; className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const n = Number(value ?? 0);
  const txt = n.toFixed(2);
  return (
    <span className={cn('num inline-flex items-baseline gap-1', className)}>
      <b className={cn('font-extrabold text-white', size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-base')}>{txt}</b>
      <span className={cn('font-semibold uppercase text-gray-400', size === 'lg' ? 'text-sm' : 'text-[11px]')}>TND</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />;
}

export function StatusBadge({ status }: { status: string }) {
  const tone: Record<string, string> = {
    pending_payment: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
    verifying: 'border-discord/30 bg-discord/10 text-discord',
    processing: 'border-brand/40 bg-brand/10 text-brand-soft',
    completed: 'border-emerald/30 bg-emerald/10 text-emerald',
    rejected: 'border-crimson/30 bg-crimson/10 text-crimson',
    refunded: 'border-zinc-600 bg-zinc-800 text-zinc-300',
    pending: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
    open: 'border-emerald/30 bg-emerald/10 text-emerald',
    closed: 'border-zinc-600 bg-zinc-800 text-zinc-300',
  };
  return <span className={cn('badge', tone[status] ?? tone.closed)}>{STATUS_LABELS[status] ?? status}</span>;
}

export function VipBadge({ tier }: { tier: VipTier }) {
  const tone: Record<VipTier, string> = {
    Iron: 'border-zinc-600 bg-zinc-800 text-zinc-300',
    Gold: 'border-amber-500/40 bg-amber-500/10 text-amber-700',
    Ascendant: 'border-emerald/40 bg-emerald/10 text-emerald',
    Radiant: 'border-brand-soft/50 bg-brand/15 text-brand-soft',
  };
  return <span className={cn('badge', tone[tier])}>{tier}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onMouseDown={onClose} role="dialog" aria-modal aria-label={title}>
      <div onMouseDown={(e) => e.stopPropagation()}
        className={cn('card max-h-[92vh] w-full animate-pop overflow-y-auto rounded-b-none p-5 sm:rounded-b-xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-hover hover:text-zinc-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      {icon && <div className="text-zinc-500">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="max-w-sm text-sm text-zinc-400">{text}</p>}
      {action}
    </div>
  );
}

export function CopyField({ label, value }: { label: string; value: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
        <p className="num truncate font-mono text-sm text-white">{value}</p>
      </div>
      <button className="btn-ghost btn-sm shrink-0" onClick={() => {
        navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>
        {copied ? <><Check className="h-3.5 w-3.5 text-emerald" />Copied</> : <><Copy className="h-3.5 w-3.5" />Copy</>}
      </button>
    </div>
  );
}
