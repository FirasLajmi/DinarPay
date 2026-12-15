import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/**
 * Closes a ticket from the website. Authorisation happens here with the visitor's session (RLS: owner or staff);
 * the transcript, status change, Discord log and channel removal are done by bot-webhook-receiver.
 */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const { data: ticket } = await sb.from('tickets').select('id, status').eq('id', params.id).maybeSingle();
  if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
  if (ticket.status === 'closed') return NextResponse.json({ ok: true, already_closed: true });

  const secret = process.env.INTERNAL_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Server is missing INTERNAL_WEBHOOK_SECRET' }, { status: 500 });

  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/bot-webhook-receiver`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
    body: JSON.stringify({ action: 'close_ticket', ticket_id: ticket.id, actor_user_id: user.id, source: 'web' }),
  });
  const body = await res.json().catch(() => ({}));
  return NextResponse.json(body, { status: res.status });
}
