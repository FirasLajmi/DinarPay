import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/** Step 1 of "Link Discord Account": redirect to Discord OAuth2 (identify scope) with a CSRF state cookie. */
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const { data: { user } } = await supabaseServer().auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/auth?next=/dashboard/connections`);

  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri = process.env.DISCORD_REDIRECT_URI;
  if (!clientId || !redirectUri) return NextResponse.redirect(`${origin}/dashboard/connections?error=not_configured`);

  const state = randomBytes(16).toString('hex');
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope: 'identify', state, prompt: 'consent' }).toString();

  const res = NextResponse.redirect(url.toString());
  res.cookies.set('dp_discord_state', state, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 600, path: '/' });
  return res;
}
