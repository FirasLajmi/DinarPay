'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ExternalLink, Loader2, MessageCircle, X } from 'lucide-react';
import { TicketChat } from '@/components/TicketChat';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { useUi } from '@/lib/ui';
import { useUnreadTotal } from '@/lib/unread';
import { friendlyError } from '@/lib/utils';
import type { PublicStoreInfo, Ticket } from '@/lib/types';

/** Bottom-right live chat. Uses the same tickets / ticket_messages tables the Discord bot syncs with. */
export function FloatingDiscordWidget() {
  const path = usePathname();
  const sb = useMemo(() => supabaseBrowser(), []);
  const { user } = useAuth();
  const toast = useToast();
  const { chatOpen, setChatOpen } = useUi();
  const { total, reload } = useUnreadTotal();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [online, setOnline] = useState(false);
  const [showTickets, setShowTickets] = useState(false);

  useEffect(() => {
    sb.rpc('public_store_info').then(({ data }) => {
      setOnline(Boolean((data as PublicStoreInfo | null)?.support_online));
      setShowTickets((data as PublicStoreInfo | null)?.show_tickets === true);
    });
  }, [sb]);

  const loadTicket = useCallback(async () => {
    if (!user) return setTicket(null);
    setLoading(true);
    const { data } = await sb.from('tickets').select('*').eq('status', 'open').order('last_message_at', { ascending: false }).limit(1);
    setTicket(((data as Ticket[]) ?? [])[0] ?? null);
    setLoading(false);
  }, [sb, user]);

  useEffect(() => { if (chatOpen) loadTicket(); }, [chatOpen, loadTicket]);
  useEffect(() => { if (!chatOpen) reload(); }, [chatOpen, reload]);

  async function start() {
    if (!user) return;
    setStarting(true);
    try {
      const id = crypto.randomUUID();
      const { error } = await sb.from('tickets').insert({ id, user_id: user.id, subject: 'Live chat from the storefront', category: 'general' });
      if (error) throw error;
      const { error: mErr } = await sb.from('ticket_messages').insert({ ticket_id: id, sender_type: 'user', sender_name: 'You', content: 'Hi, I need some help.' });
      if (mErr) throw mErr;
      await loadTicket();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setStarting(false);
    }
  }

  if (!showTickets || path.startsWith('/admin') || path.startsWith('/auth') || path.startsWith('/dashboard/tickets/')) return null;

  return (
    <div className="fixed bottom-[76px] right-4 z-50 lg:bottom-6 lg:right-6">
      {chatOpen && (
        <div className="absolute bottom-[68px] right-0 flex h-[480px] max-h-[calc(100vh-8rem)] w-[370px] max-w-[calc(100vw-2rem)] animate-pop flex-col overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-2xl" role="dialog" aria-label="Live support chat">
          <div className="flex items-center justify-between bg-blurple px-4 py-3 text-snow">
            <div className="flex items-center gap-2.5">
              <MessageCircle className="h-5 w-5" />
              <div>
                <p className="text-sm font-bold leading-tight">Live support</p>
                <p className="flex items-center gap-1.5 text-[11px] text-snow/80"><span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald' : 'bg-zinc-300'}`} />{online ? 'Staff online · synced with Discord' : 'Staff offline · we reply when back'}</p>
              </div>
            </div>
            <button onClick={() => setChatOpen(false)} aria-label="Close chat" className="rounded-full p-1.5 hover:bg-snow/15"><X className="h-4 w-4" /></button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col p-3">
            {!user ? (
              <div className="m-auto text-center">
                <p className="text-sm text-gray-300">Sign in to chat with our team. Replies sync with Discord.</p>
                <Link href="/auth" onClick={() => setChatOpen(false)} className="btn-primary mt-3">Sign in</Link>
              </div>
            ) : loading ? (
              <div className="m-auto"><Loader2 className="h-5 w-5 animate-spin text-zinc-500" /></div>
            ) : ticket ? (
              <>
                <TicketChat ticketId={ticket.id} viewer="user" closed={false} />
                <Link href={`/dashboard/tickets/${ticket.id}`} onClick={() => setChatOpen(false)} className="mt-2 inline-flex items-center justify-center gap-1 text-[11px] text-zinc-500 hover:text-brand">Open full ticket <ExternalLink className="h-3 w-3" /></Link>
              </>
            ) : (
              <div className="m-auto w-full text-center">
                <p className="text-sm text-gray-300">No open conversation. Start one and our team gets it instantly on Discord.</p>
                <button onClick={start} disabled={starting} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blurple px-4 py-3 text-sm font-bold text-snow transition hover:bg-[#4752C4] disabled:opacity-60">
                  {starting && <Loader2 className="h-4 w-4 animate-spin" />}Start Live Chat (Synced with Discord)
                </button>
                <Link href="/dashboard/tickets" onClick={() => setChatOpen(false)} className="mt-3 inline-block text-xs text-zinc-400 hover:text-brand">View all my tickets</Link>
              </div>
            )}
          </div>
        </div>
      )}
      <button onClick={() => setChatOpen(!chatOpen)} aria-label={chatOpen ? 'Close live chat' : 'Open live chat'}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-blurple text-snow shadow-2xl shadow-[#5865F2]/40 transition-transform hover:scale-105 hover:bg-[#4752C4]">
        {chatOpen ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        <span className="absolute right-0.5 top-0.5 flex h-3 w-3">
          {online && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald opacity-70" />}
          <span className={`relative inline-flex h-3 w-3 rounded-full border-2 border-blurple ${online ? 'bg-emerald' : 'bg-zinc-400'}`} />
        </span>
        {total > 0 && !chatOpen && <span className="num absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-crimson px-1 text-[11px] font-bold text-snow">{total}</span>}
      </button>
    </div>
  );
}
