// discord-oauth-callback — links a Discord account to the signed-in website user and
// retroactively claims tickets that user opened in Discord before linking.
// Called server-to-server by /api/discord/callback with the user's Supabase access token.
import { cors, db, env, json } from '../_shared/common.ts';
import { PERMS, discord } from '../_shared/discord.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const sb = db();
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'unauthorized' }, 401);
  const { data: auth, error: authErr } = await sb.auth.getUser(token);
  if (authErr || !auth.user) return json({ error: 'unauthorized' }, 401);

  const { code } = await req.json().catch(() => ({ code: null }));
  if (!code || typeof code !== 'string') return json({ error: 'missing_code' }, 400);

  try {
    // 1. Exchange the authorization code
    const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env('DISCORD_CLIENT_ID'),
        client_secret: env('DISCORD_CLIENT_SECRET'),
        grant_type: 'authorization_code',
        code,
        redirect_uri: env('DISCORD_REDIRECT_URI'),
      }),
    });
    if (!tokenRes.ok) return json({ error: 'discord_token_exchange_failed' }, 400);
    const tokens = await tokenRes.json();

    // 2. Fetch the Discord identity
    const meRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!meRes.ok) return json({ error: 'discord_identity_failed' }, 400);
    const me = await meRes.json();
    const avatar = me.avatar
      ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128`
      : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(me.id) >> 22n) % 6n)}.png`;

    // 3. Link + retroactive claim (UPDATE tickets SET user_id = ... WHERE discord_user_id = ... AND user_id IS NULL)
    const { data, error } = await sb.rpc('link_discord_account', {
      p_user_id: auth.user.id,
      p_discord_id: String(me.id),
      p_username: me.global_name ?? me.username,
      p_avatar: avatar,
    });
    if (error) {
      const msg = error.message ?? '';
      return json({ error: msg.includes('DISCORD_ALREADY_LINKED') ? 'discord_already_linked' : 'link_failed' }, 409);
    }

    // 4. Let the user see/write in the Discord channels of tickets they just claimed
    const claimed = (data?.claimed ?? []) as { id: string; discord_channel_id: string | null; status: string }[];
    await Promise.allSettled(
      claimed
        .filter((t) => t.discord_channel_id && t.status === 'open')
        .map((t) => discord('PUT', `/channels/${t.discord_channel_id}/permissions/${me.id}`, { type: 1, allow: PERMS.USER, deny: '0' })),
    );

    return json({ ok: true, discord: { id: me.id, username: me.global_name ?? me.username, avatar }, claimed: claimed.length });
  } catch (e) {
    console.error('discord-oauth-callback error', e);
    return json({ error: 'internal_error' }, 500);
  }
});
