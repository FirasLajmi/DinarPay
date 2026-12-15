// discord-ticket-bridge — Website -> Discord.
// Invoked by Postgres triggers (pg_net) with `Authorization: Bearer <INTERNAL_WEBHOOK_SECRET>`.
// Actions: create_ticket | relay_message | order_submitted | topup_submitted
import { cors, db, env, isInternal, json, setting, signStorageUrl, tnd } from '../_shared/common.ts';
import { COLORS, PERMS, discord, logEvent, postMessage, slug } from '../_shared/discord.ts';

const sb = db();
const site = () => (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');

async function createTicket(ticketId: string) {
  const { data: t } = await sb.from('tickets').select('*').eq('id', ticketId).maybeSingle();
  if (!t) return { skipped: 'ticket not found' };
  if (t.discord_channel_id || t.status !== 'open') return { skipped: 'already bridged or closed' };

  const { data: profile } = t.user_id
    ? await sb.from('profiles').select('username, email, discord_id, vip_tier').eq('id', t.user_id).maybeSingle()
    : { data: null };
  const { data: order } = t.order_id
    ? await sb.from('orders').select('order_number, total_tnd, status, payment_method').eq('id', t.order_id).maybeSingle()
    : { data: null };

  const guild = env('DISCORD_GUILD_ID');
  const staffRole = await setting('staff_role_id', 'STAFF_ROLE_ID');
  const me = await discord<{ id: string }>('GET', '/users/@me');

  const overwrites: Record<string, unknown>[] = [
    { id: guild, type: 0, allow: '0', deny: PERMS.VIEW_ONLY_DENY },
    { id: staffRole, type: 0, allow: PERMS.STAFF, deny: '0' },
    { id: me.id, type: 1, allow: PERMS.BOT, deny: '0' },
  ];
  if (profile?.discord_id) overwrites.push({ id: profile.discord_id, type: 1, allow: PERMS.USER, deny: '0' });

  const channel = await discord<{ id: string }>('POST', `/guilds/${guild}/channels`, {
    name: `ticket-${slug(profile?.username ?? 'guest')}-${t.id.slice(0, 4)}`,
    type: 0,
    parent_id: await setting('tickets_category_id', 'TICKETS_CATEGORY_ID'),
    topic: `Dinar Pay ticket #${t.ticket_number} · ${String(t.subject).slice(0, 80)}`,
    permission_overwrites: overwrites,
  });

  const { error } = await sb.from('tickets').update({ discord_channel_id: channel.id }).eq('id', t.id).is('discord_channel_id', null);
  if (error) {
    await discord('DELETE', `/channels/${channel.id}`).catch(() => {});
    throw error;
  }

  await logEvent('tickets', {
    title: '🎫 Ticket opened (website)', color: COLORS.cyan, panelPath: '/admin/tickets',
    fields: [
      { name: 'Ticket', value: `#${t.ticket_number} — ${String(t.subject).slice(0, 100)}`, inline: false },
      { name: 'Customer', value: profile?.username ?? 'Guest', inline: true },
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
    ],
  });

  const fields = [
    { name: 'Customer', value: profile ? `${profile.username ?? 'User'}\n${profile.email ?? ''}` : 'Unknown', inline: true },
    { name: 'Category', value: String(t.category), inline: true },
    { name: 'VIP', value: profile?.vip_tier ?? '—', inline: true },
  ];
  if (order) {
    fields.push({
      name: `Order #${order.order_number}`,
      value: `${tnd(order.total_tnd)} · ${order.payment_method} · ${order.status}`,
      inline: false,
    });
  }
  const links: Record<string, unknown>[] = [
    { type: 2, style: 5, label: 'Open in Admin', url: `${site()}/admin/tickets?id=${t.id}` },
  ];
  if (t.order_id) links.push({ type: 2, style: 5, label: 'View Order', url: `${site()}/admin/orders?order=${t.order_id}` });

  const mention = profile?.discord_id ? `<@${profile.discord_id}> ` : '';
  await postMessage(channel.id, {
    content: `${mention}<@&${staffRole}>`,
    allowed_mentions: { parse: [], users: profile?.discord_id ? [profile.discord_id] : [], roles: [staffRole] },
    embeds: [{
      title: `🎫 Ticket #${t.ticket_number} — ${String(t.subject).slice(0, 200)}`,
      description: 'Opened from the Dinar Pay website. Messages here sync live with the customer\'s dashboard.',
      color: COLORS.cyan,
      fields,
      timestamp: new Date().toISOString(),
    }],
    components: [
      { type: 1, components: [{ type: 2, style: 4, label: '🔒 Close Ticket', custom_id: 'ticket_close' }, ...links] },
    ],
  });

  // Replay anything written before the channel existed (e.g. the system welcome message).
  const { data: pending } = await sb.from('ticket_messages').select('id')
    .eq('ticket_id', t.id).is('discord_message_id', null).is('relayed_at', null).neq('sender_type', 'discord')
    .order('created_at');
  for (const m of pending ?? []) await relayMessage(m.id);
  return { ok: true, channel_id: channel.id };
}

async function relayMessage(messageId: string) {
  const { data: m } = await sb.from('ticket_messages')
    .update({ relayed_at: new Date().toISOString() }).eq('id', messageId).is('relayed_at', null)
    .select('*').maybeSingle();
  if (!m) return { skipped: 'already relayed' };

  const { data: t } = await sb.from('tickets').select('discord_channel_id, status').eq('id', m.ticket_id).maybeSingle();
  if (!t?.discord_channel_id) {
    // Channel not created yet: release the claim, createTicket() replays it.
    await sb.from('ticket_messages').update({ relayed_at: null }).eq('id', messageId);
    return { skipped: 'no channel yet' };
  }

  const badge: Record<string, string> = { user: '[WEB CUSTOMER]', admin: '[STAFF]', system: '[SYSTEM]' };
  const color: Record<string, number> = { user: COLORS.brand, admin: COLORS.emerald, system: COLORS.grey };
  const image = await signStorageUrl(sb, m.attachment_url, 3600);

  await postMessage(t.discord_channel_id, {
    allowed_mentions: { parse: [] },
    embeds: [{
      author: { name: `${badge[m.sender_type] ?? ''} ${m.sender_name}`.trim(), icon_url: m.sender_avatar || undefined },
      description: m.content ? String(m.content).slice(0, 4000) : undefined,
      color: color[m.sender_type] ?? COLORS.grey,
      image: image ? { url: image } : undefined,
      footer: { text: 'via Dinar Pay website' },
      timestamp: m.created_at,
    }],
  });
  return { ok: true };
}

async function orderSubmitted(orderId: string) {
  const { data: o } = await sb.from('orders')
    .select('*, profiles!orders_user_id_fkey(username, email, discord_id), order_items(quantity, unit_price_tnd, custom_payload, product_variants(name, products(title)))')
    .eq('id', orderId).maybeSingle();
  if (!o) return { skipped: 'order not found' };

  const { data: flags } = await sb.rpc('payment_reference_flags', { p_reference: o.payment_reference, p_exclude_order: o.id });
  const near = (flags?.near ?? []) as { source: string; number: number | null; reference: string }[];
  const proof = await signStorageUrl(sb, o.payment_proof_url, 60 * 60 * 24 * 7);

  const lines = (o.order_items ?? []).map((i: any) =>
    i.custom_payload
      ? `• $${i.custom_payload.usd_amount} custom top-up → ${i.custom_payload.platform}`
      : `• ${i.quantity}× ${i.product_variants?.products?.title ?? 'Item'} — ${i.product_variants?.name ?? ''}`);

  const fields = [
    { name: 'Customer', value: `${o.profiles?.username ?? 'User'}${o.profiles?.discord_id ? ` (<@${o.profiles.discord_id}>)` : ''}`, inline: true },
    { name: 'Method', value: String(o.payment_method).toUpperCase(), inline: true },
    { name: 'Amount', value: tnd(o.total_tnd), inline: true },
    { name: 'Transaction Ref', value: `\`${o.payment_reference}\``, inline: false },
    { name: 'Items', value: lines.join('\n').slice(0, 1000) || '—', inline: false },
  ];
  if (near.length) {
    fields.push({
      name: '🚨 Possible duplicate reference',
      value: near.map((n) => `${n.source === 'order' ? `Order #${n.number}` : 'Wallet top-up'}: \`${n.reference}\``).join('\n').slice(0, 1000),
      inline: false,
    });
  }

  await postMessage(await setting('admin_orders_channel_id', 'ADMIN_ORDERS_CHANNEL_ID'), {
    embeds: [{
      title: `🧾 Order #${o.order_number} — payment to verify`,
      color: near.length ? COLORS.crimson : COLORS.brand,
      fields,
      image: proof ? { url: proof } : undefined,
      timestamp: new Date().toISOString(),
    }],
    components: [{
      type: 1,
      components: [
        { type: 2, style: 3, label: '✅ Approve & Fulfill', custom_id: `order_approve:${o.id}` },
        { type: 2, style: 4, label: '❌ Reject Payment', custom_id: `order_reject:${o.id}` },
        { type: 2, style: 5, label: 'Open in Admin', url: `${site()}/admin/orders?order=${o.id}` },
      ],
    }],
  });
  return { ok: true };
}

async function topupSubmitted(txId: string) {
  const { data: w } = await sb.from('wallet_transactions')
    .select('*, profiles!wallet_transactions_user_id_fkey(username, discord_id)').eq('id', txId).maybeSingle();
  if (!w) return { skipped: 'tx not found' };
  const { data: flags } = await sb.rpc('payment_reference_flags', { p_reference: w.payment_reference, p_exclude_order: null });
  const near = (flags?.near ?? []) as { source: string; number: number | null; reference: string }[];
  const proof = await signStorageUrl(sb, w.proof_url, 60 * 60 * 24 * 7);

  const fields = [
    { name: 'Customer', value: `${w.profiles?.username ?? 'User'}${w.profiles?.discord_id ? ` (<@${w.profiles.discord_id}>)` : ''}`, inline: true },
    { name: 'Method', value: String(w.payment_method).toUpperCase(), inline: true },
    { name: 'Amount', value: tnd(w.amount_tnd), inline: true },
    { name: 'Transaction Ref', value: `\`${w.payment_reference}\``, inline: false },
  ];
  if (near.length) {
    fields.push({
      name: '🚨 Possible duplicate reference',
      value: near.map((n) => `${n.source === 'order' ? `Order #${n.number}` : 'Wallet top-up'}: \`${n.reference}\``).join('\n').slice(0, 1000),
      inline: false,
    });
  }
  await postMessage(await setting('admin_orders_channel_id', 'ADMIN_ORDERS_CHANNEL_ID'), {
    embeds: [{
      title: '💳 Wallet top-up — payment to verify',
      color: near.length ? COLORS.crimson : COLORS.cyan,
      fields,
      image: proof ? { url: proof } : undefined,
      timestamp: new Date().toISOString(),
    }],
    components: [{
      type: 1,
      components: [
        { type: 2, style: 3, label: '✅ Approve Top-up', custom_id: `topup_approve:${w.id}` },
        { type: 2, style: 4, label: '❌ Reject', custom_id: `topup_reject:${w.id}` },
        { type: 2, style: 5, label: 'Open in Admin', url: `${site()}/admin/orders?tab=topups` },
      ],
    }],
  });
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!isInternal(req)) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.action) return json({ error: 'bad_request' }, 400);
  try {
    switch (body.action) {
      case 'create_ticket': return json(await createTicket(String(body.ticket_id)));
      case 'relay_message': return json(await relayMessage(String(body.message_id)));
      case 'order_submitted': return json(await orderSubmitted(String(body.order_id)));
      case 'topup_submitted': return json(await topupSubmitted(String(body.tx_id)));
      default: return json({ error: 'unknown_action' }, 400);
    }
  } catch (e) {
    console.error('discord-ticket-bridge error', body.action, e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
