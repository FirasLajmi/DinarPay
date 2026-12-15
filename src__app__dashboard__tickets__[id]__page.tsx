'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Loader2, Lock } from 'lucide-react';
import { Skeleton, StatusBadge } from '@/components/ui';
import { TicketChat } from '@/components/TicketChat';
import { supabaseBrowser } from '@/lib/supabase/client';
import { resolveStorageUrl } from '@/lib/storage';
import { useToast } from '@/lib/toast';
import { downloadTranscript } from '@/lib/transcript';
import type { Ticket, TicketMessage } from '@/lib/types';

export default function TicketRoom({ params }: { params: { id: string } }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [missing, setMissing] = useState(false);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    sb.from('tickets').select('*').eq('id', params.id).maybeSingle().then(({ data }) => (data ? setTicket(data as Ticket) : setMissing(true)));
    const ch = sb.channel(`ticket-row-${params.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tickets', filter: `id=eq.${params.id}` }, (p) => setTicket(p.new as Ticket))
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, params.id]);

  const onMessages = useCallback((m: TicketMessage[]) => setMessages(m), []);

  async function close() {
    if (!confirm('Close this ticket? A transcript will be saved and the Discord channel removed.')) return;
    setClosing(true);
    const res = await fetch(`/api/tickets/${params.id}/close`, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setClosing(false);
    if (!res.ok) return toast.error(body.error ?? 'Could not close the ticket');
    toast.success('Ticket closed');
    setTicket((t) => (t ? { ...t, status: 'closed' } : t));
  }

  async function serverTranscript() {
    const url = await resolveStorageUrl(ticket?.transcript_url, 300);
    if (url) window.open(url, '_blank');
    else if (ticket) downloadTranscript(ticket, messages);
  }

  if (missing) return <p className="card p-6 text-center text-zinc-400">Ticket not found. <Link className="text-brand-soft underline" href="/dashboard/tickets">Back to tickets</Link></p>;
  if (!ticket) return <Skeleton className="h-96" />;

  return (
    <div className="flex h-[calc(100vh-14rem)] min-h-[420px] flex-col md:h-[calc(100vh-12rem)]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link href="/dashboard/tickets" className="text-xs text-zinc-400 hover:text-zinc-100">← All tickets</Link>
          <h1 className="truncate font-display text-lg font-bold">#{ticket.ticket_number} · {ticket.subject}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            {ticket.discord_channel_id && <span className="badge border-discord/30 bg-discord/10 text-discord">● Live Discord sync</span>}
            {ticket.order_id && <Link href="/dashboard/orders" className="badge border-line hover:bg-hover">View order</Link>}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost btn-sm" onClick={serverTranscript}><Download className="h-3.5 w-3.5" />Transcript</button>
          {ticket.status === 'open' && (
            <button className="btn-danger btn-sm" onClick={close} disabled={closing}>{closing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}Close</button>
          )}
        </div>
      </div>
      <div className="card flex min-h-0 flex-1 flex-col px-3 pb-3">
        <TicketChat ticketId={ticket.id} viewer="user" closed={ticket.status === 'closed'} onMessages={onMessages} />
      </div>
    </div>
  );
}
