'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Download, Loader2, Lock, MessageSquareText, Pencil, Trash2 } from 'lucide-react';
import { Empty, Modal, Skeleton, StatusBadge } from '@/components/ui';
import { TicketChat } from '@/components/TicketChat';
import { supabaseBrowser } from '@/lib/supabase/client';
import { resolveStorageUrl } from '@/lib/storage';
import { useToast } from '@/lib/toast';
import { downloadTranscript } from '@/lib/transcript';
import { cn, friendlyError, timeAgo } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import type { Ticket, TicketMessage } from '@/lib/types';

const CATS: Record<string, string> = { order: '🛒 Order', custom_usd: '💵 Custom USD', general: '❓ General', custom_help: '🛠️ Custom help' };
const PRIOS = ['urgent', 'high', 'normal', 'low'] as const;
const PRIO_W: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const PRIO_CLS: Record<string, string> = { urgent: 'border-crimson/40 bg-crimson/10 text-crimson', high: 'border-amber-500/40 bg-amber-500/10 text-amber-400', normal: 'border-line text-zinc-400', low: 'border-line text-zinc-500' };
type Staff = { id: string; username: string | null; email: string | null };
type Canned = { id: string; title: string; body: string };

type Row = Ticket & { profiles: { username: string | null; email: string | null } | null };

function Desk() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const selectedId = params.get('id');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<'open' | 'closed'>('open');
  const [search, setSearch] = useState('');
  const [closing, setClosing] = useState(false);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const { profile } = useAuth();
  const [catF, setCatF] = useState('all');
  const [prioF, setPrioF] = useState('all');
  const [staff, setStaff] = useState<Staff[]>([]);
  const [canned, setCanned] = useState<Canned[]>([]);
  const [insert, setInsert] = useState<{ id: number; text: string } | null>(null);
  const [edit, setEdit] = useState<{ subject: string; category: string; priority: string; assigned_to: string; notes: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [cannedOpen, setCannedOpen] = useState(false);
  const [cForm, setCForm] = useState<{ id: string; title: string; body: string }>({ id: '', title: '', body: '' });

  const loadCanned = useCallback(async () => {
    const { data } = await sb.from('canned_replies').select('id, title, body').order('sort_order').order('created_at');
    setCanned((data as Canned[]) ?? []);
  }, [sb]);
  useEffect(() => {
    loadCanned();
    sb.from('profiles').select('id, username, email').in('role', ['staff', 'admin']).then(({ data }) => setStaff((data as Staff[]) ?? []));
  }, [sb, loadCanned]);

  const load = useCallback(async () => {
    const [t, u] = await Promise.all([
      sb.from('tickets').select('*, profiles!tickets_user_id_fkey(username, email)').order('last_message_at', { ascending: false }).limit(150),
      sb.rpc('ticket_unread'),
    ]);
    setRows((t.data as unknown as Row[]) ?? []);
    const m: Record<string, number> = {};
    ((u.data as { ticket_id: string; unread: number }[]) ?? []).forEach((r) => { m[r.ticket_id] = r.unread; });
    setUnread(m);
  }, [sb]);

  useEffect(() => {
    load();
    const ch = sb.channel('admin-tickets')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_messages' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, load)
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [sb, load]);

  const selected = rows?.find((r) => r.id === selectedId) ?? null;
  const list = (rows ?? []).filter((r) => r.status === status &&
    (catF === 'all' || r.category === catF) && (prioF === 'all' || (r.priority ?? 'normal') === prioF) &&
    (!search || `${r.subject} ${r.profiles?.username ?? ''} ${r.profiles?.email ?? ''} ${r.ticket_number}`.toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => (status === 'open' ? (PRIO_W[a.priority ?? 'normal'] - PRIO_W[b.priority ?? 'normal']) : 0) || (new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()));
  const onMessages = useCallback((m: TicketMessage[]) => setMessages(m), []);

  async function close() {
    if (!selected || !confirm('Close this ticket? A transcript is saved and the Discord channel is removed.')) return;
    setClosing(true);
    const res = await fetch(`/api/tickets/${selected.id}/close`, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setClosing(false);
    if (!res.ok) return toast.error(body.error ?? 'Could not close ticket');
    toast.success('Ticket closed');
    load();
  }

  async function openEdit() {
    if (!selected) return;
    const { data } = await sb.from('ticket_notes').select('notes').eq('ticket_id', selected.id).maybeSingle();
    setEdit({ subject: selected.subject, category: selected.category, priority: selected.priority ?? 'normal', assigned_to: selected.assigned_to ?? '', notes: (data as { notes: string } | null)?.notes ?? '' });
  }
  async function saveEdit() {
    if (!selected || !edit) return;
    setSaving(true);
    const a = await sb.rpc('admin_update_ticket', { p_ticket_id: selected.id, p_subject: edit.subject, p_category: edit.category, p_priority: edit.priority, p_assigned_to: edit.assigned_to || null });
    const b = a.error ? null : await sb.rpc('admin_save_ticket_notes', { p_ticket_id: selected.id, p_notes: edit.notes });
    setSaving(false);
    const err = a.error ?? b?.error;
    if (err) return toast.error(/function|column|relation/i.test(err.message) ? 'Run 013_stock_and_ticket_tools.sql in Supabase first.' : friendlyError(err));
    toast.success('Ticket saved');
    setEdit(null);
    load();
  }
  async function removeTicket() {
    if (!selected || !confirm(`Delete ticket #${selected.ticket_number} and all its messages for good?`)) return;
    const { error } = await sb.rpc('admin_delete_ticket', { p_ticket_id: selected.id });
    if (error) return toast.error(error.message.includes('FORBIDDEN') ? 'Only an admin can delete tickets.' : friendlyError(error));
    toast.success('Ticket deleted');
    router.push('/admin/tickets');
    load();
  }
  async function saveCanned() {
    if (!cForm.title.trim() || !cForm.body.trim()) return toast.error('Give the reply a title and a text.');
    const row = { title: cForm.title.trim().slice(0, 80), body: cForm.body.trim().slice(0, 2000) };
    const { error } = cForm.id ? await sb.from('canned_replies').update(row).eq('id', cForm.id) : await sb.from('canned_replies').insert(row);
    if (error) return toast.error(friendlyError(error));
    setCForm({ id: '', title: '', body: '' });
    loadCanned();
  }
  async function deleteCanned(id: string) {
    const { error } = await sb.from('canned_replies').delete().eq('id', id);
    if (error) return toast.error(friendlyError(error));
    loadCanned();
  }

  async function transcript() {
    if (!selected) return;
    const url = await resolveStorageUrl(selected.transcript_url, 300);
    if (url) window.open(url, '_blank'); else downloadTranscript(selected, messages);
  }

  return (
    <div className="space-y-3">
      <h1 className="h1">Support desk</h1>
      <div className="grid h-[calc(100vh-12rem)] min-h-[480px] gap-3 md:grid-cols-[320px_1fr]">
        <div className={cn('card flex min-h-0 flex-col', selected && 'hidden md:flex')}>
          <div className="space-y-2 border-b border-line p-3">
            <input className="input" placeholder="Search tickets…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="grid grid-cols-2 rounded-lg border border-line bg-canvas p-0.5 text-xs">
              {(['open', 'closed'] as const).map((s) => <button key={s} onClick={() => setStatus(s)} className={cn('rounded-md py-1.5 capitalize', status === s ? 'bg-brand text-canvas' : 'text-zinc-400')}>{s}</button>)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select className="input !py-1.5 text-xs" value={catF} onChange={(e) => setCatF(e.target.value)} aria-label="Type">
                <option value="all">All types</option>{Object.entries(CATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <select className="input !py-1.5 text-xs" value={prioF} onChange={(e) => setPrioF(e.target.value)} aria-label="Priority">
                <option value="all">All priorities</option>{PRIOS.map((p) => <option key={p} value={p} className="capitalize">{p}</option>)}
              </select>
            </div>
            <button className="btn-ghost btn-sm w-full" onClick={() => setCannedOpen(true)}><MessageSquareText className="h-3.5 w-3.5" />Quick replies</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {rows === null && <Skeleton className="m-3 h-16" />}
            {rows && list.length === 0 && <p className="p-6 text-center text-sm text-zinc-500">No tickets</p>}
            {list.map((r) => (
              <Link key={r.id} href={`/admin/tickets?id=${r.id}`} className={cn('flex items-center gap-2 border-b border-line px-3 py-3 hover:bg-hover', r.id === selectedId && 'bg-hover')}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">#{r.ticket_number} · {r.subject}</p>
                  <p className="truncate text-xs text-zinc-500">{r.profiles?.username ?? 'Unlinked Discord user'} · {timeAgo(r.last_message_at)}</p>
                  <div className="mt-1 flex gap-1">
                    {r.discord_channel_id && <span className="badge border-discord/30 bg-discord/10 py-0 text-[10px] text-discord">Discord</span>}
                    {r.order_id && <span className="badge border-line py-0 text-[10px]">Order</span>}
                    {r.category === 'custom_help' && <span className="badge border-brand/30 bg-brand/10 py-0 text-[10px] text-brand-soft">Custom help</span>}
                    {(r.priority ?? 'normal') !== 'normal' && <span className={cn('badge py-0 text-[10px] capitalize', PRIO_CLS[r.priority ?? 'normal'])}>{r.priority}</span>}
                    {r.assigned_to && r.assigned_to === profile?.id && <span className="badge border-line py-0 text-[10px]">Mine</span>}
                  </div>
                </div>
                {unread[r.id] > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-discord px-1 text-[11px] font-bold text-canvas">{unread[r.id]}</span>}
              </Link>
            ))}
          </div>
        </div>

        <div className={cn('card flex min-h-0 flex-col p-3', !selected && 'hidden md:flex')}>
          {!selected ? <Empty title="Select a ticket" text="Messages sync live with the customer's dashboard and the Discord channel." /> : (
            <>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div className="min-w-0">
                  <button className="mb-1 flex items-center gap-1 text-xs text-zinc-400 md:hidden" onClick={() => router.push('/admin/tickets')}><ArrowLeft className="h-3 w-3" />All tickets</button>
                  <h2 className="truncate font-display font-bold">#{selected.ticket_number} · {selected.subject}</h2>
                  <p className="text-xs text-zinc-500">{selected.profiles?.username ?? 'Discord user'} {selected.profiles?.email && `· ${selected.profiles.email}`}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <StatusBadge status={selected.status} />
                    <span className="badge border-line">{CATS[selected.category] ?? selected.category}</span>
                    <span className={cn('badge capitalize', PRIO_CLS[selected.priority ?? 'normal'])}>{selected.priority ?? 'normal'}</span>
                    {selected.assigned_to && <span className="badge border-line">Assigned: {staff.find((s) => s.id === selected.assigned_to)?.username ?? 'staff'}</span>}
                    {selected.discord_channel_id && <span className="badge border-discord/30 bg-discord/10 text-discord">● Discord sync</span>}
                    {selected.order_id && <Link className="badge border-line hover:bg-hover" href="/admin/orders?status=all">View order</Link>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost btn-sm" onClick={openEdit}><Pencil className="h-3.5 w-3.5" />Edit</button>
                  {selected.status === 'closed' && profile?.role === 'admin' && <button className="btn-ghost btn-sm text-crimson" onClick={removeTicket}><Trash2 className="h-3.5 w-3.5" />Delete</button>}
                  <button className="btn-ghost btn-sm" onClick={transcript}><Download className="h-3.5 w-3.5" />Transcript</button>
                  {selected.status === 'open' && <button className="btn-danger btn-sm" onClick={close} disabled={closing}>{closing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}Close</button>}
                </div>
              </div>
              {selected.status === 'open' && canned.length > 0 && (
                <select className="input mt-2 !py-1.5 text-xs" value="" aria-label="Insert a quick reply" onChange={(e) => { const c = canned.find((x) => x.id === e.target.value); if (c) setInsert({ id: Date.now(), text: c.body }); }}>
                  <option value="">Insert a quick reply…</option>{canned.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              )}
              <TicketChat key={selected.id} ticketId={selected.id} viewer="admin" closed={selected.status === 'closed'} onMessages={onMessages} insert={insert} />
            </>
          )}
        </div>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={selected ? `Edit ticket #${selected.ticket_number}` : 'Edit ticket'}>
        {edit && (
          <div className="space-y-3">
            <div><span className="label">Subject</span><input className="input" maxLength={200} value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="label">Type</span>
                <select className="input" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{Object.entries(CATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div><span className="label">Priority</span>
                <select className="input capitalize" value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value })}>{[...PRIOS].reverse().map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
            </div>
            <div><span className="label">Assigned to</span>
              <select className="input" value={edit.assigned_to} onChange={(e) => setEdit({ ...edit, assigned_to: e.target.value })}>
                <option value="">Nobody</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.username ?? s.email}</option>)}
              </select></div>
            <div><span className="label">Private notes (the customer never sees these)</span>
              <textarea className="input min-h-24" maxLength={4000} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></div>
            <button className="btn-primary w-full" onClick={saveEdit} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save ticket</button>
          </div>
        )}
      </Modal>

      <Modal open={cannedOpen} onClose={() => setCannedOpen(false)} title="Quick replies" wide>
        <div className="space-y-3">
          <p className="text-xs text-zinc-500">Saved answers you can insert into any ticket from the “Insert a quick reply” menu.</p>
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {canned.length === 0 && <p className="text-sm text-zinc-500">No quick replies yet.</p>}
            {canned.map((c) => (
              <div key={c.id} className="flex items-start gap-2 rounded-lg border border-line p-2.5">
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{c.title}</p><p className="line-clamp-2 text-xs text-zinc-500">{c.body}</p></div>
                <button className="btn-ghost btn-sm" onClick={() => setCForm({ id: c.id, title: c.title, body: c.body })}><Pencil className="h-3.5 w-3.5" /></button>
                <button className="btn-ghost btn-sm text-crimson" aria-label="Delete" onClick={() => deleteCanned(c.id)}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t border-line pt-3">
            <input className="input" maxLength={80} placeholder="Title (for you)" value={cForm.title} onChange={(e) => setCForm({ ...cForm, title: e.target.value })} />
            <textarea className="input min-h-20" maxLength={2000} placeholder="The message that is sent" value={cForm.body} onChange={(e) => setCForm({ ...cForm, body: e.target.value })} />
            <div className="flex gap-2">
              <button className="btn-primary" onClick={saveCanned}>{cForm.id ? 'Save changes' : 'Add reply'}</button>
              {cForm.id && <button className="btn-ghost" onClick={() => setCForm({ id: '', title: '', body: '' })}>Cancel</button>}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function AdminTicketsPage() {
  return <Suspense><Desk /></Suspense>;
}
