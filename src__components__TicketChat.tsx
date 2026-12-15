'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, Send } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { fileExt, playChime, useStorageUrl, validateImage } from '@/lib/storage';
import { compressImage } from '@/lib/image';
import { cn, fmtDateTime, friendlyError } from '@/lib/utils';
import type { TicketMessage } from '@/lib/types';

function Attachment({ url }: { url: string }) {
  const src = useStorageUrl(url);
  if (!src) return <div className="skeleton mt-2 h-32 w-48" />;
  return (
    <a href={src} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="attachment" className="mt-2 max-h-64 rounded-lg border border-line" loading="lazy" />
    </a>
  );
}

const sideOf = (m: TicketMessage) => (m.sender_type === 'admin' ? 'staff' : m.sender_type === 'system' ? 'system' : 'customer');

/** Real-time Web <-> Discord chat. `viewer` decides which side counts as "mine". */
export function TicketChat({ ticketId, viewer, closed, onMessages, insert }: {
  ticketId: string; viewer: 'user' | 'admin'; closed: boolean; onMessages?: (m: TicketMessage[]) => void;
  /** Text to drop into the message box (for example a canned reply). Change `id` to insert again. */
  insert?: { id: number; text: string } | null;
}) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const { profile } = useAuth();
  const toast = useToast();
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  useEffect(() => { if (insert?.text) setText((t) => (t ? `${t.trimEnd()}\n${insert.text}` : insert.text).slice(0, 4000)); }, [insert?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const markRead = useCallback(() => { sb.rpc('mark_ticket_read', { p_ticket_id: ticketId }); }, [sb, ticketId]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    sb.from('ticket_messages').select('*').eq('ticket_id', ticketId).order('created_at').limit(500)
      .then(({ data }) => {
        if (!alive) return;
        setMessages((data as TicketMessage[]) ?? []);
        setLoading(false);
        markRead();
      });

    const ch = sb.channel(`ticket-${ticketId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_messages', filter: `ticket_id=eq.${ticketId}` }, (payload) => {
        const m = payload.new as TicketMessage;
        setMessages((prev) => {
          if (prev.some((x) => x.id === m.id)) return prev.map((x) => (x.id === m.id ? m : x));   // replace optimistic copy
          const mine = viewer === 'admin' ? m.sender_type === 'admin' : m.sender_type === 'user';
          if (!mine) playChime();
          return [...prev, m];
        });
        markRead();
      })
      .subscribe();
    return () => {
      alive = false;
      sb.removeChannel(ch);
    };
  }, [sb, ticketId, viewer, markRead]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    onMessages?.(messages);
  }, [messages, onMessages]);

  async function send() {
    const content = text.trim();
    if ((!content && !file) || sending || closed) return;
    if (file) {
      const bad = validateImage(file);
      if (bad) return toast.error(bad);
    }
    setSending(true);
    const original = file;
    const upload = original ? await compressImage(original) : null;
    const id = crypto.randomUUID();
    let attachment: string | null = null;
    try {
      if (upload) {
        const path = `${ticketId}/${id}.${fileExt(upload)}`;
        const { error } = await sb.storage.from('ticket-attachments').upload(path, upload, { contentType: upload.type });
        if (error) throw error;
        attachment = `storage://ticket-attachments/${path}`;
      }
      // Optimistic UI: show immediately; realtime INSERT replaces it by id.
      const optimistic: TicketMessage = {
        id, ticket_id: ticketId, sender_type: viewer === 'admin' ? 'admin' : 'user',
        sender_name: profile?.username ?? 'You', sender_avatar: null, content, attachment_url: attachment,
        discord_message_id: null, created_at: new Date().toISOString(),
      };
      setMessages((p) => [...p, optimistic]);
      setText('');
      setFile(null);
      const { error } = await sb.from('ticket_messages').insert({
        id, ticket_id: ticketId, sender_type: optimistic.sender_type, sender_name: optimistic.sender_name,
        content, attachment_url: attachment,
      });
      if (error) {
        setMessages((p) => p.filter((m) => m.id !== id));
        setText(content);
        throw error;
      }
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-3" aria-live="polite">
        {loading && [0, 1, 2].map((i) => <div key={i} className={cn('skeleton h-14 w-3/5', i % 2 && 'ml-auto')} />)}
        {!loading && messages.length === 0 && <p className="py-10 text-center text-sm text-zinc-500">No messages yet. Say hello 👋</p>}
        {messages.map((m) => {
          const side = sideOf(m);
          if (side === 'system') {
            return <div key={m.id} className="mx-auto max-w-[90%] whitespace-pre-wrap rounded-lg border border-line bg-surface px-3 py-2 text-center text-xs text-zinc-400">{m.content}</div>;
          }
          const mine = viewer === 'admin' ? side === 'staff' : side === 'customer' && m.sender_type === 'user';
          return (
            <div key={m.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
              <div className="mb-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                <span className="font-medium text-zinc-300">{m.sender_name}</span>
                {side === 'staff' ? <span className="badge border-emerald/30 bg-emerald/10 py-0 text-emerald">STAFF</span>
                  : m.sender_type === 'discord' ? <span className="badge border-discord/30 bg-discord/10 py-0 text-discord">DISCORD</span>
                  : <span className="badge border-brand/40 bg-brand/10 py-0 text-brand-soft">WEB</span>}
                <span>{fmtDateTime(m.created_at)}</span>
              </div>
              <div className={cn('max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm',
                mine ? 'rounded-br-sm bg-brand font-medium text-canvas' : 'rounded-bl-sm border border-line bg-surface')}>
                {m.content}
                {m.attachment_url && <Attachment url={m.attachment_url} />}
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {closed ? (
        <p className="rounded-lg border border-line bg-surface px-3 py-3 text-center text-sm text-zinc-400">This ticket is closed.</p>
      ) : (
        <div className="border-t border-line pt-3">
          {file && (
            <div className="mb-2 flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-1.5 text-xs">
              <span className="truncate">📎 {file.name}</span>
              <button className="text-crimson" onClick={() => setFile(null)}>Remove</button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <button className="btn-ghost !px-3" onClick={() => fileInput.current?.click()} aria-label="Attach image"><ImagePlus className="h-4 w-4" /></button>
            <textarea className="input max-h-32 min-h-[42px] flex-1 resize-none" rows={1} placeholder="Write a message… (Ctrl+V to paste a screenshot)" value={text} maxLength={4000}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
                if (img) { e.preventDefault(); setFile(img); toast.info('Screenshot attached'); }
              }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="btn-primary !px-3" onClick={send} disabled={sending || (!text.trim() && !file)} aria-label="Send">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
