'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, LifeBuoy, Plus } from 'lucide-react';
import { Empty, Modal, Skeleton, StatusBadge } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { cn, friendlyError, timeAgo } from '@/lib/utils';
import type { Ticket } from '@/lib/types';

const CATS = [
  { key: 'order', label: '🛒 Order support' },
  { key: 'custom_usd', label: '💵 Custom USD' },
  { key: 'general', label: '❓ General help' },
  { key: 'custom_help', label: '🛠️ Custom help' },
] as const;

export default function TicketsPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [showNew, setShowNew] = useState(false);
  const [category, setCategory] = useState<(typeof CATS)[number]['key']>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [t, u] = await Promise.all([
      sb.from('tickets').select('*').order('last_message_at', { ascending: false }).limit(100),
      sb.rpc('ticket_unread'),
    ]);
    setTickets((t.data as Ticket[]) ?? []);
    const map: Record<string, number> = {};
    ((u.data as { ticket_id: string; unread: number }[]) ?? []).forEach((r) => { map[r.ticket_id] = r.unread; });
    setUnread(map);
  }, [sb]);

  useEffect(() => {
    load();
    const ch = sb.channel('tickets-list')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_messages' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, load)
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, load]);

  async function create() {
    if (!user) return;
    if (subject.trim().length < 3) return toast.error('Give your ticket a short subject.');
    if (message.trim().length < 3) return toast.error('Describe your request.');
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      const { error } = await sb.from('tickets').insert({ id, user_id: user.id, subject: subject.trim().slice(0, 120), category });
      if (error) throw error;
      const { error: mErr } = await sb.from('ticket_messages').insert({ ticket_id: id, sender_type: 'user', sender_name: 'You', content: message.trim() });
      if (mErr) throw mErr;
      router.push(`/dashboard/tickets/${id}`);
    } catch (e) {
      toast.error(friendlyError(e));
      setBusy(false);
    }
  }

  const shown = (tickets ?? []).filter((t) => t.status === tab);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h1">Support tickets</h1>
        <button className="btn-primary" onClick={() => setShowNew(true)}><Plus className="h-4 w-4" />New ticket</button>
      </div>
      <p className="text-sm text-zinc-400">Web and Discord tickets in one place. Replies sync live in both directions.</p>

      <div className="inline-flex rounded-lg border border-line bg-surface p-1 text-sm">
        {(['open', 'closed'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn('rounded-md px-4 py-1.5 capitalize', tab === t ? 'bg-brand text-canvas' : 'text-zinc-400')}>{t === 'closed' ? 'Archived' : 'Open'}</button>
        ))}
      </div>

      {tickets === null && [0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}
      {tickets && shown.length === 0 && <Empty icon={<LifeBuoy className="h-8 w-8" />} title={tab === 'open' ? 'No open tickets' : 'No archived tickets'} text="Need help? Open a ticket and our staff will answer on the website or in Discord." />}
      <div className="space-y-2">
        {shown.map((t) => (
          <Link key={t.id} href={`/dashboard/tickets/${t.id}`} className="card flex items-center gap-3 p-4 transition hover:bg-hover">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">#{t.ticket_number} · {t.subject}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span>{timeAgo(t.last_message_at)}</span>
                {t.discord_channel_id && <span className="badge border-discord/30 bg-discord/10 py-0 text-discord">Discord synced</span>}
                {t.order_id && <span className="badge border-line py-0">Order</span>}
              </p>
            </div>
            {unread[t.id] > 0 && <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-discord px-1.5 text-xs font-bold text-canvas">{unread[t.id]}</span>}
            <StatusBadge status={t.status} />
          </Link>
        ))}
      </div>

      <Modal open={showNew} onClose={() => setShowNew(false)} title="New support ticket">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {CATS.map((c) => <button key={c.key} onClick={() => setCategory(c.key)} className={cn('rounded-lg border px-3 py-2 text-sm', category === c.key ? 'border-brand bg-brand/10 text-brand-soft' : 'border-line hover:bg-hover')}>{c.label}</button>)}
          </div>
          <div><label className="label" htmlFor="s">Subject</label><input id="s" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} /></div>
          <div><label className="label" htmlFor="m">Message</label><textarea id="m" className="input min-h-[110px]" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} /></div>
          <button className="btn-primary w-full" onClick={create} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Open ticket</button>
        </div>
      </Modal>
    </div>
  );
}
