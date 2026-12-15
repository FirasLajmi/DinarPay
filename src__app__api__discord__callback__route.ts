import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/** Step 2: Discord redirects here. We verify state, then hand the code to the discord-oauth-callback Edge Function. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const back = (q: string) => NextResponse.redirect(`${origin}/dashboard/connections?${q}`);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const cookieState = request.cookies.get('dp_discord_state')?.value;

  if (searchParams.get('error')) return back('error=denied');
  if (!code || !state || !cookieState || state !== cookieState) return back('error=state');

  const sb = supabaseServer();
  const { data: { session } } = await sb.auth.getSession();
  const { data: { user } } = await sb.auth.getUser();
  if (!session || !user) return NextResponse.redirect(`${origin}/auth?next=/dashboard/connections`);

  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/discord-oauth-callback`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    },
    body: JSON.stringify({ code }),
  });
  const body = await res.json().catch(() => ({}));
  const out = res.ok ? back(`linked=1&claimed=${body.claimed ?? 0}`) : back(`error=${encodeURIComponent(body.error ?? 'link_failed')}`);
  out.cookies.delete('dp_discord_state');
  return out;
}
