'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Wallet } from 'lucide-react';
import { Empty, Modal, Skeleton, VipBadge } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { cn, fmtTND, friendlyError, timeAgo } from '@/lib/utils';
import type { Profile } from '@/lib/types';

export default function AdminUsersPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const { user } = useAuth();
  const [users, setUsers] = useState<Profile[] | null>(null);
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'all' | 'admin' | 'staff' | 'user'>('all');
  const [adj, setAdj] = useState<{ u: Profile; mode: 'add' | 'remove'; amount: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function applyAdjust() {
    if (!adj) return;
    const n = Number(adj.amount);
    if (!(n > 0)) return toast.error('Enter an amount above 0');
    if (adj.note.trim().length < 3) return toast.error('Write a short reason (3+ letters)');
    setBusy(true);
    const { error } = await sb.rpc('admin_adjust_wallet', { p_user_id: adj.u.id, p_amount: adj.mode === 'add' ? n : -n, p_note: adj.note });
    setBusy(false);
    if (error) return toast.error(error.message.includes('INSUFFICIENT_WALLET') ? 'The user does not have that much in the wallet.' : error.message.includes('does not exist') ? 'Run 004_admin_everything.sql in Supabase first.' : friendlyError(error));
    toast.success(`Wallet updated: ${adj.mode === 'add' ? '+' : '-'}${fmtTND(n)}`);
    setAdj(null);
    load();
  }

  const load = useCallback(async () => {
    const { data } = await sb.from('profiles')
      .select('id, email, username, discord_id, discord_username, discord_avatar, wallet_balance_tnd, total_spent_tnd, vip_tier, referral_code, referred_by, role, created_at')
      .order('created_at', { ascending: false }).limit(300);
    setUsers((data as Profile[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  async function setUserRole(u: Profile, next: string) {
    if (!u.email) return;
    if (!confirm(`Change ${u.email} to ${next}?`)) return;
    const { error } = await sb.rpc('admin_set_role', { p_email: u.email, p_role: next });
    if (error) return toast.error(friendlyError(error));
    toast.success(`${u.email} is now ${next}.`);
    load();
  }

  const shown = (users ?? []).filter((u) => {
    if (role !== 'all' && u.role !== role) return false;
    const t = q.trim().toLowerCase();
    return !t || `${u.email ?? ''} ${u.username ?? ''} ${u.discord_username ?? ''}`.toLowerCase().includes(t);
  });
  const liability = (users ?? []).reduce((n, u) => n + Number(u.wallet_balance_tnd), 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Users</h1>
        <p className="mt-1 text-sm text-zinc-400">{users ? `${users.length} accounts · ${fmtTND(liability)} held in wallets` : 'Loading…'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input className="input pl-10" placeholder="Search email, username or Discord…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="inline-flex rounded-xl border border-white/10 bg-pill p-1 text-sm">
          {(['all', 'admin', 'staff', 'user'] as const).map((r) => (
            <button key={r} onClick={() => setRole(r)} className={cn('rounded-lg px-3 py-1.5 capitalize', role === r ? 'bg-brand font-semibold text-canvas' : 'text-zinc-400')}>{r}</button>
          ))}
        </div>
      </div>

      {users === null && <Skeleton className="h-48" />}
      {users && shown.length === 0 && <Empty title="No users match" />}
      <div className="space-y-2">
        {shown.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/[0.07] bg-surface p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{u.username || '—'} <span className="font-normal text-zinc-500">{u.email}</span></p>
              <p className="mt-0.5 text-xs text-zinc-500">
                Joined {timeAgo(u.created_at)}{u.discord_username ? ` · Discord ${u.discord_username}` : ''}{u.referral_code ? ` · code ${u.referral_code}` : ''}
              </p>
            </div>
            <VipBadge tier={u.vip_tier} />
            <div className="text-right text-xs"><p className="num font-semibold text-white">{fmtTND(u.wallet_balance_tnd)}</p><p className="text-zinc-500">spent {fmtTND(u.total_spent_tnd)}</p></div>
            <button className="btn-ghost btn-sm" onClick={() => setAdj({ u, mode: 'add', amount: '', note: '' })}><Wallet className="h-3.5 w-3.5" />Wallet</button>
            <select className="input !w-auto !py-1.5 text-xs" value={u.role} disabled={u.id === user?.id} aria-label={`Role of ${u.email}`} onChange={(e) => setUserRole(u, e.target.value)}>
              <option value="user">user</option><option value="staff">staff</option><option value="admin">admin</option>
            </select>
          </div>
        ))}
      </div>

      <Modal open={!!adj} onClose={() => setAdj(null)} title="Change wallet balance">
        {adj && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">{adj.u.email} · now <b className="text-white">{fmtTND(adj.u.wallet_balance_tnd)}</b></p>
            <div className="inline-flex rounded-xl border border-line bg-pill p-1 text-sm">
              {(['add', 'remove'] as const).map((m) => <button key={m} onClick={() => setAdj({ ...adj, mode: m })} className={cn('rounded-lg px-4 py-1.5', adj.mode === m ? 'bg-brand font-semibold text-snow' : 'text-zinc-400')}>{m === 'add' ? 'Add money' : 'Remove money'}</button>)}
            </div>
            <div><span className="label">Amount (TND)</span><input type="number" min="0" step="0.5" className="input" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} /></div>
            <div><span className="label">Reason (saved in the audit log)</span><input className="input" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="e.g. Cash top-up in store" /></div>
            <button className="btn-primary w-full" onClick={applyAdjust} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{adj.mode === 'add' ? 'Add to wallet' : 'Remove from wallet'}</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
