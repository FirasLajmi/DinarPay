// discord-admin — lets a website ADMIN control the Discord server/bot from the admin panel.
// Caller sends their normal Supabase session token; we check role = 'admin' here, then use the bot token.
// Actions: overview | test_log | build_shop | add_product | create_roles | create_channel | setup_server | announce | post_product | post_shop | post_ticket_panel | post_role_panel | delete_post | refresh_post | moderate
import { configRow, cors, db, env, forgetConfigCache, json } from '../_shared/common.ts';
import { COLORS, PERMS, discord, logEvent, postMessage } from '../_shared/discord.ts';
import { checkSuppliers } from '../_shared/supplier.ts';
import { ShopError, buildShop, createProduct, listing, record, syncStockPosts } from '../_shared/shop.ts';

const sb = db();
class Bad extends Error { constructor(public status: number, m: string) { super(m); } }

const DANGEROUS = (1n << 3n) | (1n << 5n) | (1n << 28n) | (1n << 4n) | (1n << 2n) | (1n << 1n) | (1n << 13n) | (1n << 17n);
// Administrator, Manage Guild, Manage Roles, Manage Channels, Ban, Kick, Manage Messages, Mention Everyone
const guild = () => env('DISCORD_GUILD_ID');
const dt = (n: number) => `${Number(n).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} DT`;
const validId = (v: unknown) => typeof v === 'string' && /^\d{15,25}$/.test(v);
const validHttps = (v: unknown) => typeof v === 'string' && /^https:\/\/[^\s]+$/i.test(v);

async function actions(a: string, b: any, actor: string) {
  switch (a) {
    case 'overview': {
      const [g, channels, roles] = await Promise.all([
        discord('GET', `/guilds/${guild()}?with_counts=true`),
        discord('GET', `/guilds/${guild()}/channels`),
        discord('GET', `/guilds/${guild()}/roles`),
      ]);
      const cats = new Map<string, string>((channels as any[]).filter((c) => c.type === 4).map((c) => [c.id, c.name]));
      return {
        guild: { name: g.name, members: g.approximate_member_count, online: g.approximate_presence_count, icon: g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png` : null },
        categories: (channels as any[]).filter((c) => c.type === 4).sort((x, y) => x.position - y.position).map((c) => ({ id: c.id, name: c.name })),
        channels: (channels as any[]).filter((c) => c.type === 0 || c.type === 5).sort((x, y) => x.position - y.position)
          .map((c) => ({ id: c.id, name: c.name, category: cats.get(c.parent_id) ?? null })),
        roles: (roles as any[]).filter((r) => r.id !== guild()).sort((x, y) => y.position - x.position)
          .map((r) => ({ id: r.id, name: r.name, managed: r.managed, safe: !r.managed && (BigInt(r.permissions) & DANGEROUS) === 0n })),
      };
    }
    case 'setup_server': {
      // Finds (by name) or creates the Tickets category, #admin-orders, #ticket-logs and the Staff role, then saves their IDs.
      const g = guild();
      const [channels, roles, me] = await Promise.all([
        discord('GET', `/guilds/${g}/channels`) as Promise<any[]>, discord('GET', `/guilds/${g}/roles`) as Promise<any[]>, discord('GET', '/users/@me') as Promise<any>,
      ]);
      const { data: row } = await sb.from('discord_config').select('*').eq('id', 1).maybeSingle();
      const created: string[] = [], found: string[] = [];
      const save: Record<string, string> = {};

      let staffRole: string = row?.staff_role_id ?? '';
      if (!staffRole) {
        const r = roles.find((x) => !x.managed && String(x.name).toLowerCase() === 'staff');
        if (r) { staffRole = r.id; found.push('Staff role'); }
        else { staffRole = (await discord('POST', `/guilds/${g}/roles`, { name: 'Staff', mentionable: true, permissions: '0' })).id; created.push('Staff role'); }
        save.staff_role_id = staffRole;
      }
      const priv = [
        { id: g, type: 0, allow: '0', deny: PERMS.VIEW_ONLY_DENY },
        { id: staffRole, type: 0, allow: PERMS.STAFF, deny: '0' },
        { id: me.id, type: 1, allow: PERMS.BOT, deny: '0' },
      ];
      const byName = (type: number, test: (n: string) => boolean) => channels.find((c) => c.type === type && test(String(c.name).toLowerCase()));
      const make = async (name: string, type: number, parent?: string) =>
        (await discord('POST', `/guilds/${g}/channels`, { name, type, ...(parent ? { parent_id: parent } : {}), permission_overwrites: priv })).id as string;

      if (!row?.tickets_category_id) {
        const c = byName(4, (n) => n === 'tickets' || n === 'ticket');
        if (c) { save.tickets_category_id = c.id; found.push('Tickets category'); }
        else { save.tickets_category_id = await make('Tickets', 4); created.push('Tickets category'); }
      }
      let staffCat: string | undefined;
      const needStaffChannels = !row?.admin_orders_channel_id || !row?.ticket_logs_channel_id;
      if (needStaffChannels) {
        const c = byName(4, (n) => n === 'staff');
        staffCat = c ? c.id : await make('Staff', 4);
      }
      if (!row?.admin_orders_channel_id) {
        const c = byName(0, (n) => n === 'admin-orders' || n === 'admin-order');
        if (c) { save.admin_orders_channel_id = c.id; found.push('#admin-orders'); }
        else { save.admin_orders_channel_id = await make('admin-orders', 0, staffCat); created.push('#admin-orders'); }
      }
      if (!row?.ticket_logs_channel_id) {
        const c = byName(0, (n) => /^ticket\w*-?logs?$/.test(n));
        if (c) { save.ticket_logs_channel_id = c.id; found.push(`#${c.name}`); }
        else { save.ticket_logs_channel_id = await make('ticket-logs', 0, staffCat); created.push('#ticket-logs'); }
      }
      if (Object.keys(save).length) await sb.from('discord_config').update({ ...save, updated_at: new Date().toISOString() }).eq('id', 1);
      return { ok: true, created, found };
    }
    case 'announce': {
      if (!validId(b.channel_id)) throw new Bad(400, 'Pick a channel.');
      const title = String(b.title ?? '').trim().slice(0, 200), text = String(b.message ?? '').trim().slice(0, 3500);
      if (!title || !text) throw new Bad(400, 'Write a title and a message.');
      let content: string | undefined; const allowed: any = { parse: [] };
      if (b.ping === 'role' && validId(b.role_id)) { content = `<@&${b.role_id}>`; allowed.roles = [b.role_id]; }
      else if (b.ping === 'everyone' || b.ping === 'here') { content = `@${b.ping}`; allowed.parse = ['everyone']; }
      const sent = await postMessage(b.channel_id, {
        content, allowed_mentions: allowed,
        embeds: [{ title, description: text, color: COLORS.brand, timestamp: new Date().toISOString(),
          ...(validHttps(b.image_url) ? { image: { url: b.image_url } } : {}) }],
      });
      await record('announce', sent, title, actor);
      return { ok: true };
    }
    case 'post_product': case 'post_shop': {
      if (!validId(b.channel_id)) throw new Bad(400, 'Pick a channel.');
      const posts = a === 'post_product' ? await listing([String(b.product_id)]) : await listing(undefined, b.category || undefined);
      if (!posts.length) throw new Bad(404, 'No active products found.');
      for (const { product_id, title, ...payload } of posts) await record('product', await postMessage(b.channel_id, payload), title, actor, product_id);
      return { ok: true, posted: posts.length };
    }
    case 'build_shop': {
      const ids: string[] = (Array.isArray(b.product_ids) ? b.product_ids : []).map(String).slice(0, 6);
      if (!ids.length) throw new Bad(400, 'No products given.');
      return { ok: true, ...(await buildShop(ids, actor)) };
    }
    case 'supplier_check': {
      // Admin pressed "Check supplier stock now" (all linked options, or just the ones given).
      const ids = (Array.isArray(b.variant_ids) ? b.variant_ids : []).map(String);
      const r = await checkSuppliers({ variantIds: ids.length ? ids : undefined, force: true, max: 40 });
      try { await syncStockPosts(); } catch (e) { console.error('supplier_check sync', (e as Error).message); }
      return { ok: true, ...r };
    }
    case 'add_product': {
      // Product on the website + (optionally) its Buy card in a channel that ALREADY exists. No channels are created or changed.
      const title = String(b.title ?? '').trim();
      const { data: same } = title ? await sb.from('products').select('id, title').ilike('title', title.replace(/[%_]/g, ' ')).limit(1) : { data: [] };
      let id: string, name: string, reused = false;
      if (same?.length) { id = same[0].id; name = same[0].title; reused = true; }
      else {
        try { const made = await createProduct(b); id = made.product_id; name = made.title; } catch (e) { if (e instanceof ShopError) throw new Bad(400, e.message); throw e; }
      }
      if (!validId(b.channel_id)) return { ok: true, product_id: id, title: name, posted: false, reused };
      const { data: dup } = await sb.from('discord_posts').select('id').eq('product_id', id).eq('channel_id', b.channel_id).eq('kind', 'product').limit(1);
      if (dup?.length) return { ok: true, product_id: id, title: name, posted: false, reused, already: true };
      const [card] = await listing([id]);
      if (!card) throw new Bad(404, 'The product has no active option yet.');
      const { product_id, title: t2, ...payload } = card;
      await record('product', await postMessage(b.channel_id, payload), t2, actor, product_id);
      return { ok: true, product_id: id, title: name, posted: true, reused };
    }
    case 'create_roles': {
      const wanted = (Array.isArray(b.roles) ? b.roles : []).slice(0, 12).map((r: any) => ({
        name: String(r?.name ?? '').trim().slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(String(r?.color)) ? parseInt(String(r.color).slice(1), 16) : 0,
        hoist: r?.hoist !== false, key: String(r?.key ?? ''),
      })).filter((r: any) => r.name);
      if (!wanted.length) throw new Bad(400, 'Pick at least one role.');
      const existing = (await discord('GET', `/guilds/${guild()}/roles`)) as any[];
      const created: string[] = [], found: string[] = [];
      const ids: Record<string, string> = {};
      for (const r of wanted) {
        const have = existing.find((x) => String(x.name).toLowerCase() === r.name.toLowerCase());
        if (have) { found.push(r.name); ids[r.key] = have.id; continue; }
        // Plain roles on purpose: no permissions are given here. Give powers in Discord → Server Settings → Roles.
        const role = await discord('POST', `/guilds/${guild()}/roles`, { name: r.name, color: r.color, hoist: r.hoist, mentionable: false, permissions: '0' });
        created.push(r.name); ids[r.key] = role.id;
      }
      // Remember the roles the bot needs, only where nothing is chosen yet.
      const { data: cur } = await sb.from('discord_config').select('staff_role_id, customer_role_id').eq('id', 1).maybeSingle();
      const patch: Record<string, string> = {};
      if (ids.staff && !cur?.staff_role_id) patch.staff_role_id = ids.staff;
      if (ids.verified && !cur?.customer_role_id) patch.customer_role_id = ids.verified;
      if (Object.keys(patch).length) { await sb.from('discord_config').update(patch).eq('id', 1); forgetConfigCache(); }
      return { ok: true, created, found, saved: Object.keys(patch) };
    }
    case 'create_channel': {
      const name = String(b.name ?? '').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
      if (!name) throw new Bad(400, 'Give it a name.');
      const me = await discord('GET', '/users/@me');
      const lock = b.read_only ? [
        { id: guild(), type: 0, allow: '0', deny: String((1n << 11n) | (1n << 35n) | (1n << 36n)) },
        { id: (me as any).id, type: 1, allow: String((1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)), deny: '0' },
      ] : undefined;
      if (b.kind === 'category') {
        await discord('POST', `/guilds/${guild()}/channels`, { name, type: 4, ...(lock ? { permission_overwrites: lock } : {}) });
        return { ok: true };
      }
      await discord('POST', `/guilds/${guild()}/channels`, { name, type: 0, ...(validId(b.parent_id) ? { parent_id: b.parent_id } : {}), ...(lock ? { permission_overwrites: lock } : {}) });
      return { ok: true };
    }
    case 'post_ticket_panel': {
      if (!validId(b.channel_id)) throw new Bad(400, 'Pick a channel.');
      forgetConfigCache();
      const cfg = await configRow();
      const cats = (Array.isArray(cfg.ticket_categories) ? cfg.ticket_categories : []).filter((c: any) => c && c.enabled !== false && c.key && c.label).slice(0, 5);
      if (!cats.length) throw new Bad(400, 'Turn on at least one ticket category first.');
      const sent = await postMessage(b.channel_id, {
        embeds: [{ title: String(cfg.panel_title || 'Dinar Pay Support').slice(0, 200), color: COLORS.brand,
          description: String(cfg.panel_description || 'Need help with an order, a custom USD top-up, or anything else?\nPick a category below — a private channel opens for you and our staff.\n\nYour ticket also appears in your **Dinar Pay dashboard** when your Discord account is linked, and messages sync live both ways.').slice(0, 3500) }],
        components: [{ type: 1, components: cats.map((c: any, i: number) => ({
          type: 2, style: i === 0 ? 1 : 2, label: String(c.label).slice(0, 80), custom_id: `ticket_open:${String(c.key).slice(0, 40)}`,
        })) }],
      });
      await record('ticket_panel', sent, 'Support ticket panel', actor);
      return { ok: true };
    }
    case 'test_log': {
      forgetConfigCache();
      const cfg = await configRow();
      if (!validId(cfg.log_channel_id)) throw new Bad(400, 'Pick a log channel and press Save first.');
      await postMessage(cfg.log_channel_id, { embeds: [{ title: '✅ Log channel works', color: COLORS.emerald, description: 'Activity from tickets, orders and the admin panel will show up here.', footer: { text: 'Dinar Pay' }, timestamp: new Date().toISOString() }] });
      return { ok: true };
    }
    case 'post_role_panel': {
      if (!validId(b.channel_id)) throw new Bad(400, 'Pick a channel.');
      const ids: string[] = (Array.isArray(b.role_ids) ? b.role_ids : []).filter(validId).slice(0, 5);
      if (!ids.length) throw new Bad(400, 'Pick at least one role.');
      const roles = (await discord('GET', `/guilds/${guild()}/roles`)) as any[];
      const picked = ids.map((id) => roles.find((r) => r.id === id)).filter(Boolean);
      const bad = picked.find((r) => r.managed || (BigInt(r.permissions) & DANGEROUS) !== 0n);
      if (bad) throw new Bad(400, `"${bad.name}" has admin or moderation powers, so members cannot pick it themselves.`);
      const sent = await postMessage(b.channel_id, {
        embeds: [{ title: String(b.title || 'Pick your roles').slice(0, 100), color: COLORS.brand,
          description: 'Press a button to get or remove a role.\n\n' + picked.map((r) => `• <@&${r.id}>`).join('\n') }],
        allowed_mentions: { parse: [] },
        components: [{ type: 1, components: picked.map((r) => ({ type: 2, style: 2, label: String(r.name).slice(0, 80), custom_id: `role:${r.id}` })) }],
      });
      await record('role_panel', sent, String(b.title || 'Role panel').slice(0, 100), actor);
      return { ok: true };
    }
    case 'delete_post': case 'refresh_post': {
      const { data: post } = await sb.from('discord_posts').select('*').eq('id', String(b.post_id)).maybeSingle();
      if (!post) throw new Bad(404, 'Post not found.');
      if (a === 'delete_post') {
        await discord('DELETE', `/channels/${post.channel_id}/messages/${post.message_id}`).catch((e) => {
          if (!String(e.message).includes('404')) throw e; // already deleted in Discord: just clean up the list
        });
        await sb.from('discord_posts').delete().eq('id', post.id);
        return { ok: true };
      }
      if (post.kind !== 'product' || !post.product_id) throw new Bad(400, 'Only product posts can be refreshed.');
      const [fresh] = await listing([post.product_id]);
      if (!fresh) throw new Bad(404, 'This product is hidden or deleted, so it cannot be refreshed. Delete the post instead.');
      const { product_id: _p, title: _t, ...payload } = fresh;
      await discord('PATCH', `/channels/${post.channel_id}/messages/${post.message_id}`, payload);
      return { ok: true };
    }
    case 'moderate': {
      if (!validId(b.user_id)) throw new Bad(400, 'Paste a valid Discord user ID (numbers only).');
      const g = guild();
      const reason = String(b.reason ?? '').slice(0, 300);
      if (b.type === 'kick') await discord('DELETE', `/guilds/${g}/members/${b.user_id}`);
      else if (b.type === 'ban') await discord('PUT', `/guilds/${g}/bans/${b.user_id}`, { delete_message_seconds: 0 });
      else if (b.type === 'unban') await discord('DELETE', `/guilds/${g}/bans/${b.user_id}`);
      else if (b.type === 'timeout') {
        const min = Math.max(0, Math.min(40320, Number(b.minutes) || 0));
        await discord('PATCH', `/guilds/${g}/members/${b.user_id}`, { communication_disabled_until: min ? new Date(Date.now() + min * 60_000).toISOString() : null });
      } else throw new Bad(400, 'Unknown action.');
      await sb.rpc('_audit', { p_actor: actor, p_action: `discord.${b.type}`, p_entity_type: 'discord_user', p_entity_id: b.user_id, p_meta: { reason, minutes: b.minutes ?? null } });
      return { ok: true };
    }
    default: throw new Bad(400, 'Unknown action.');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return json({ error: 'Please log in again.' }, 401);
  const { data: me } = await sb.from('profiles').select('role').eq('id', auth.user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'Admins only.' }, 403);

  const body = await req.json().catch(() => null);
  if (!body?.action) return json({ error: 'bad_request' }, 400);
  try {
    const out = await actions(String(body.action), body, auth.user.id);
    if (!['overview', 'test_log', 'build_shop', 'supplier_check'].includes(body.action)) {
      await logEvent('admin', { title: `🛠️ Admin: ${String(body.action).replace(/_/g, ' ')}`, panelPath: '/admin/discord', fields: [{ name: 'Admin', value: String(auth.user.email ?? auth.user.id), inline: true }, ...(body.title ? [{ name: 'Title', value: String(body.title).slice(0, 200), inline: true }] : [])] });
    }
    if (!['overview', 'moderate', 'delete_post', 'refresh_post', 'build_shop'].includes(body.action)) {
      await sb.rpc('_audit', { p_actor: auth.user.id, p_action: `discord.${body.action}`, p_entity_type: 'discord_channel', p_entity_id: String(body.channel_id ?? ''), p_meta: { title: body.title ?? body.product_id ?? null } });
    }
    return json(out);
  } catch (e) {
    if (e instanceof Bad) return json({ error: e.message }, e.status);
    const m = String((e as Error).message ?? e);
    console.error('discord-admin', body.action, m);
    if (m.includes('403') || m.includes('50013') || m.includes('50001')) return json({ error: 'The bot has no permission there. Give it access to that channel, and move its role higher (Server Settings → Roles).' }, 502);
    if (m.includes('Missing environment variable')) return json({ error: 'Discord is not set up on the server yet. Set the Discord secrets for Edge Functions.' }, 500);
    if (m.includes('10007') || m.includes('10013')) return json({ error: 'That member was not found in the server.' }, 404);
    return json({ error: 'Discord refused the request. Check the bot permissions.' }, 502);
  }
});
