// bot-webhook-receiver — Discord -> Website.
// The Discord bot (and the Next.js ticket-close route) call this with
// `Authorization: Bearer <INTERNAL_WEBHOOK_SECRET>`. It is the ONLY database gateway the bot has.
// Actions: ticket_precheck | create_ticket | relay_message | balance | deliver |
//          order_decision | topup_decision | close_ticket |
//          bot_config | shop_list | shop_create_product | shop_sync | shop_stock_sync | supplier_sync | shop_product | shop_order | shop_channel | shop_channel_order | shop_proof
import { configRow, cors, db, isInternal, json, signStorageUrl, setting } from '../_shared/common.ts';
import { COLORS, discord, logEvent, postMessage } from '../_shared/discord.ts';
import { checkSuppliers } from '../_shared/supplier.ts';
import { ShopError, buildShop, createProduct, stockLevels, syncStockPosts, unpostedProductIds } from '../_shared/shop.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const sb = db();

class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

async function staffProfileByDiscord(discordId: string) {
  const { data } = await sb.from('profiles').select('id, role, username').eq('discord_id', discordId).maybeSingle();
  if (!data || !['staff', 'admin'].includes(data.role)) {
    throw new HttpError(403, 'Your Discord account is not linked to a staff account on the Dinar Pay website.', 'STAFF_NOT_LINKED');
  }
  return data;
}

async function ticketPrecheck(p: any) {
  const { data: profile } = await sb.from('profiles').select('id').eq('discord_id', p.discord_user_id).maybeSingle();
  let q = sb.from('tickets').select('id', { count: 'exact', head: true }).eq('status', 'open');
  q = profile ? q.or(`discord_user_id.eq.${p.discord_user_id},user_id.eq.${profile.id}`) : q.eq('discord_user_id', p.discord_user_id);
  const { count } = await q;
  const limit = Number((await configRow()).max_open_tickets) || 3;
  return { ok: (count ?? 0) < limit, open: count ?? 0, limit, linked: !!profile };
}

async function createTicket(p: any) {
  if (!p.channel_id || !p.discord_user_id) throw new HttpError(400, 'bad_request');
  const category = ['order', 'custom_usd', 'general', 'custom_help'].includes(p.category) ? p.category : 'general';
  const { data: profile } = await sb.from('profiles').select('id').eq('discord_id', p.discord_user_id).maybeSingle();
  const { data: t, error } = await sb.from('tickets').insert({
    user_id: profile?.id ?? null,
    discord_user_id: String(p.discord_user_id),
    discord_channel_id: String(p.channel_id),
    subject: String(p.subject ?? 'Discord support request').slice(0, 120),
    category,
  }).select('id, ticket_number').single();
  if (error) throw error;
  await sb.from('ticket_messages').insert({
    ticket_id: t.id, sender_type: 'system', sender_name: 'Dinar Pay',
    content: `Ticket opened from Discord by ${p.discord_username ?? 'a customer'}.${profile ? '' : ' Link your Discord account on the Dinar Pay website to see this ticket in your dashboard.'}`,
    relayed_at: new Date().toISOString(),
  });
  await logEvent('tickets', {
    title: '🎫 Ticket opened', color: COLORS.cyan, panelPath: '/admin/tickets',
    fields: [
      { name: 'Ticket', value: `#${t.ticket_number}`, inline: true }, { name: 'Type', value: String(p.subject ?? category), inline: true },
      { name: 'Customer', value: String(p.discord_username ?? 'Discord user'), inline: true }, { name: 'Channel', value: `<#${p.channel_id}>`, inline: true },
    ],
  });
  return { ok: true, ticket_id: t.id, ticket_number: t.ticket_number, linked: !!profile };
}

async function relayMessage(p: any) {
  const { data: t } = await sb.from('tickets').select('id, status').eq('discord_channel_id', String(p.channel_id)).maybeSingle();
  if (!t) return { skipped: 'not a ticket channel' };
  if (t.status === 'closed') return { skipped: 'ticket closed' };

  const atts = (p.attachments ?? []) as { url: string; content_type?: string; name?: string }[];
  const image = atts.find((a) => (a.content_type ?? '').startsWith('image/'));
  const others = atts.filter((a) => a !== image).map((a) => a.url);
  const content = [String(p.content ?? ''), ...others].filter(Boolean).join('\n').slice(0, 4000);
  if (!content && !image) return { skipped: 'empty' };

  const { error } = await sb.from('ticket_messages').upsert({
    ticket_id: t.id,
    sender_type: p.is_staff ? 'admin' : 'discord',
    sender_name: String(p.author?.name ?? 'Discord user').slice(0, 60),
    sender_avatar: p.author?.avatar ?? null,
    content,
    attachment_url: image?.url ?? null,
    discord_message_id: String(p.discord_message_id),
    relayed_at: new Date().toISOString(),        // never echo back to Discord (loop prevention)
  }, { onConflict: 'discord_message_id', ignoreDuplicates: true });
  if (error) throw error;
  return { ok: true };
}

async function balance(p: any) {
  const { data: profile } = await sb.from('profiles')
    .select('id, username, wallet_balance_tnd, vip_tier, total_spent_tnd').eq('discord_id', String(p.discord_user_id)).maybeSingle();
  if (!profile) return { linked: false };
  const { data: orders } = await sb.from('orders').select('order_number, status, total_tnd')
    .eq('user_id', profile.id).in('status', ['pending_payment', 'verifying', 'processing'])
    .order('created_at', { ascending: false }).limit(5);
  return { linked: true, ...profile, active_orders: orders ?? [] };
}

async function deliver(p: any) {
  const actor = await staffProfileByDiscord(String(p.discord_user_id));
  const { data: order } = await sb.from('orders').select('id').eq('order_number', Number(p.order_number)).maybeSingle();
  if (!order) throw new HttpError(404, `Order #${p.order_number} not found.`);
  const { data, error } = await sb.rpc('admin_fulfill_order', {
    p_order_id: order.id, p_manual_deliveries: [{ note: String(p.note ?? '') }], p_actor_id: actor.id,
  });
  if (error) throw new HttpError(400, cleanRpcError(error.message), 'RPC_ERROR');
  return { ok: true, ...data };
}

async function orderDecision(p: any) {
  const actor = await staffProfileByDiscord(String(p.discord_user_id));
  if (p.decision === 'approve') {
    const { data, error } = await sb.rpc('admin_fulfill_order', { p_order_id: p.order_id, p_manual_deliveries: [], p_actor_id: actor.id });
    if (error) throw new HttpError(400, cleanRpcError(error.message), 'RPC_ERROR');
    await logEvent('orders', { title: '✅ Order approved', color: COLORS.emerald, panelPath: '/admin/orders', fields: [{ name: 'Order', value: String(data?.order_number ?? p.order_id), inline: true }, { name: 'By', value: actor.username, inline: true }] });
    return { ok: true, actor: actor.username, ...data };
  }
  const { data, error } = await sb.rpc('admin_reject_order', {
    p_order_id: p.order_id, p_reason: p.reason ?? 'Rejected via Discord', p_actor_id: actor.id,
  });
  if (error) throw new HttpError(400, cleanRpcError(error.message), 'RPC_ERROR');
  await logEvent('orders', { title: '❌ Order rejected', color: COLORS.crimson, panelPath: '/admin/orders', fields: [{ name: 'Order', value: String(data?.order_number ?? p.order_id), inline: true }, { name: 'By', value: actor.username, inline: true }, { name: 'Reason', value: String(p.reason ?? 'Rejected via Discord') }] });
  return { ok: true, actor: actor.username, ...data };
}

async function topupDecision(p: any) {
  const actor = await staffProfileByDiscord(String(p.discord_user_id));
  const { data, error } = await sb.rpc('admin_review_topup', {
    p_tx_id: p.tx_id, p_approve: p.decision === 'approve', p_actor_id: actor.id,
  });
  if (error) throw new HttpError(400, cleanRpcError(error.message), 'RPC_ERROR');
  await logEvent('orders', { title: p.decision === 'approve' ? '✅ Wallet top-up approved' : '❌ Wallet top-up rejected', color: p.decision === 'approve' ? COLORS.emerald : COLORS.crimson, panelPath: '/admin/wallet', fields: [{ name: 'By', value: actor.username, inline: true }] });
  return { ok: true, actor: actor.username, ...data };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function transcriptHtml(t: any, msgs: any[]): string {
  const rows = msgs.map((m) => `
    <div class="m ${esc(m.sender_type)}">
      <div class="h"><b>${esc(m.sender_name)}</b> <span class="b">${esc(m.sender_type)}</span>
        <time>${esc(new Date(m.created_at).toISOString())}</time></div>
      <div class="c">${esc(m.content).replace(/\n/g, '<br>')}</div>
      ${m.attachment_url && !String(m.attachment_url).startsWith('storage://') ? `<a href="${esc(m.attachment_url)}">attachment</a>` : ''}
      ${m.attachment_url && String(m.attachment_url).startsWith('storage://') ? '<i>[image attachment stored in ticket-attachments]</i>' : ''}
    </div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Ticket #${t.ticket_number} transcript</title>
<style>body{background:#09090B;color:#e4e4e7;font:14px/1.5 system-ui;max-width:820px;margin:32px auto;padding:0 16px}
h1{color:#6E96F5}.m{border:1px solid #27272A;background:#111116;border-radius:10px;padding:10px 14px;margin:8px 0}
.m.admin{border-color:#10B98166}.m.system{opacity:.75}.b{font-size:11px;color:#06B6D4;margin-left:6px}
time{float:right;color:#71717a;font-size:12px}a{color:#6E96F5}</style></head><body>
<h1>Dinar Pay — Ticket #${t.ticket_number}</h1><p>${esc(t.subject)} · ${esc(t.category)} · opened ${esc(t.created_at)}</p>${rows}</body></html>`;
}

async function closeTicket(p: any) {
  let q = sb.from('tickets').select('*');
  q = p.ticket_id ? q.eq('id', p.ticket_id) : q.eq('discord_channel_id', String(p.channel_id));
  const { data: t } = await q.maybeSingle();
  if (!t) throw new HttpError(404, 'Ticket not found.');
  if (t.status === 'closed') return { ok: true, already_closed: true };

  // --- authorisation: staff or ticket owner --------------------------------
  let actorName = String(p.actor_name ?? 'Unknown');
  let allowed = false;
  const { data: owner } = t.user_id
    ? await sb.from('profiles').select('id, discord_id').eq('id', t.user_id).maybeSingle()
    : { data: null };
  if (p.actor_user_id) {
    const { data: actor } = await sb.from('profiles').select('id, role, username').eq('id', p.actor_user_id).maybeSingle();
    if (actor) {
      actorName = actor.username ?? actorName;
      allowed = ['staff', 'admin'].includes(actor.role) || t.user_id === actor.id;
    }
  } else if (p.actor_discord_id) {
    const did = String(p.actor_discord_id);
    allowed = p.actor_is_staff === true || t.discord_user_id === did || owner?.discord_id === did;
  }
  if (!allowed) throw new HttpError(403, 'Only staff or the ticket owner can close this ticket.');

  // --- transcript -----------------------------------------------------------
  const { data: msgs } = await sb.from('ticket_messages').select('*').eq('ticket_id', t.id).order('created_at');
  const messages = msgs ?? [];
  const jsonBody = JSON.stringify({ ticket: t, closed_by: actorName, closed_at: new Date().toISOString(), messages }, null, 2);
  const htmlBody = transcriptHtml(t, messages);
  const bucket = sb.storage.from('ticket-transcripts');
  const up1 = await bucket.upload(`${t.id}/transcript.json`, new Blob([jsonBody], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
  const up2 = await bucket.upload(`${t.id}/transcript.html`, new Blob([htmlBody], { type: 'text/html' }), { upsert: true, contentType: 'text/html' });
  if (up1.error || up2.error) throw new Error(`Transcript upload failed: ${(up1.error ?? up2.error)?.message}`);
  const transcriptRef = `storage://ticket-transcripts/${t.id}/transcript.html`;

  const { error: updErr } = await sb.from('tickets').update({ status: 'closed', transcript_url: transcriptRef }).eq('id', t.id).eq('status', 'open');
  if (updErr) throw updErr;
  await sb.from('ticket_messages').insert({
    ticket_id: t.id, sender_type: 'system', sender_name: 'Dinar Pay',
    content: `🔒 Ticket closed by ${actorName}. A transcript was saved.`, relayed_at: new Date().toISOString(),
  });
  await sb.from('audit_logs').insert({
    actor_id: p.actor_user_id ?? null, action: 'ticket.closed', entity_type: 'ticket', entity_id: t.id,
    metadata: { ticket_number: t.ticket_number, closed_by: actorName, source: p.source ?? 'discord', messages: messages.length },
  });

  // --- Discord side: log + delayed channel removal ----------------------------
  const logUrl = await signStorageUrl(sb, transcriptRef, 60 * 60 * 24 * 7);
  const discordWork = (async () => {
    await logEvent('tickets', { title: '🔒 Ticket closed', color: COLORS.grey, panelPath: '/admin/tickets', fields: [{ name: 'Ticket', value: `#${t.ticket_number}`, inline: true }, { name: 'Closed by', value: actorName, inline: true }] });
    const logsChannel = await setting('ticket_logs_channel_id', 'TICKET_LOGS_CHANNEL_ID', false);
    if (logsChannel) {
      await postMessage(logsChannel, {
        embeds: [{
          title: `🔒 Ticket #${t.ticket_number} closed`, color: COLORS.grey,
          fields: [
            { name: 'Subject', value: String(t.subject).slice(0, 200), inline: false },
            { name: 'Closed by', value: actorName, inline: true },
            { name: 'Messages', value: String(messages.length), inline: true },
            { name: 'Source', value: String(p.source ?? 'discord'), inline: true },
            ...(logUrl ? [{ name: 'Transcript (7-day link)', value: `[Open HTML transcript](${logUrl})`, inline: false }] : []),
          ],
          timestamp: new Date().toISOString(),
        }],
      }).catch((e) => console.error('log post failed', e));
    }
    if (t.discord_channel_id) {
      await postMessage(t.discord_channel_id, { content: '🔒 This ticket is closed. Channel will be deleted in 5 seconds…' }).catch(() => {});
      await new Promise((r) => setTimeout(r, 5000));
      await discord('DELETE', `/channels/${t.discord_channel_id}`).catch((e) => console.error('channel delete failed', e));
    }
  })();
  try { EdgeRuntime.waitUntil(discordWork); } catch { /* local dev */ }

  return { ok: true, ticket_id: t.id, ticket_number: t.ticket_number, transcript_url: transcriptRef, messages: messages.length };
}


// ---------------------------------------------------------------- Discord shop
const SHOP_ERRORS: Record<string, string> = {
  NOT_LINKED: 'Your Discord account is not linked to Dinar Pay yet. Log in on the website with Discord first.',
  STORE_MAINTENANCE: 'The store is in maintenance mode. Please try again later.',
  VARIANT_NOT_FOUND: 'This option is no longer available.', PRODUCT_NOT_FOUND: 'This product is no longer available.',
  OUT_OF_STOCK: 'Sorry, this item is out of stock.', INSUFFICIENT_BALANCE: 'Not enough money in your wallet. Pick another payment method.',
  INVALID_REGION: 'Invalid region. Use one of the regions shown in the form.', INVALID_RIOT_ID: 'Invalid Riot ID. Use the format Name#TAG.',
  INVALID_CUSTOM_TARGET: 'Please fill in the account details.', INVALID_PAYMENT_METHOD: 'That payment method is not available.',
  INVALID_REFERENCE: 'The transaction reference is too short.', INVALID_PROOF: 'The screenshot could not be saved. Upload it again.',
  DUPLICATE_REFERENCE: 'This transaction reference was already used. Check it and try again.',
  ORDER_NOT_PAYABLE: 'This order does not need a payment anymore.', ORDER_NOT_FOUND: 'Order not found.',
};
const shopError = (e: any): never => {
  const m = String(e?.message ?? e);
  const hit = Object.keys(SHOP_ERRORS).find((k) => m.includes(k));
  if (hit) throw new HttpError(400, SHOP_ERRORS[hit], hit);
  throw e;
};

async function shopProducts(filter: { ids?: string[]; query?: string; category?: string; limit?: number }) {
  let q = sb.from('products').select('id, title, slug, description, category, image_url, input_schema, product_variants(id, name, price_tnd, delivery_type, is_active)')
    .eq('is_active', true).order('sort_order').order('created_at');
  if (filter.ids?.length) q = q.in('id', filter.ids);
  if (filter.category) q = q.eq('category', filter.category);
  if (filter.query) q = q.ilike('title', `%${filter.query.replace(/[%_,()]/g, ' ').trim()}%`);
  const { data, error } = await q.limit(filter.limit ?? 50);
  if (error) throw error;
  const levels = await stockLevels();
  const out = [];
  for (const p of data ?? []) {
    const variants = [];
    for (const v of (p.product_variants ?? []).filter((x: any) => x.is_active)) {
      const lv = levels.get(v.id);
      variants.push({ id: v.id, name: v.name, price_tnd: Number(v.price_tnd), delivery_type: v.delivery_type, in_stock: lv ? lv.in_stock : true, low: lv?.low === true, units: lv?.units ?? null });
    }
    variants.sort((a, b) => a.price_tnd - b.price_tnd);
    out.push({ id: p.id, title: p.title, slug: p.slug, description: p.description, category: p.category, image_url: p.image_url,
      input_schema: p.input_schema ?? {}, variants, in_stock: variants.some((v) => v.in_stock) });
  }
  return out;
}

async function botConfig() {
  const { data } = await sb.from('discord_config').select('*').eq('id', 1).maybeSingle();
  return { config: data ?? {} };
}

// Creates a product (and its options) from Discord.
async function shopCreateProduct(p: any) {
  try { return await createProduct(p); } catch (e) {
    if (e instanceof ShopError) throw new HttpError(400, e.message, e.code);
    throw e;
  }
}

// Builds Discord channels for products. With no ids: every active product that is not posted yet (max 4 per call).
async function shopSync(p: any) {
  const ids = Array.isArray(p.product_ids) && p.product_ids.length ? p.product_ids.map(String).slice(0, 6) : await unpostedProductIds(4);
  if (!ids.length) return { done: [], skipped: [], failed: [] };
  return await buildShop(ids, null);
}

async function shopList(p: any) {
  return { products: await shopProducts({ ids: p.ids, query: p.query, category: p.category, limit: Math.min(Number(p.limit) || 25, 100) }) };
}

async function shopProduct(p: any) {
  const [product] = await shopProducts({ ids: [String(p.product_id)] });
  if (!product) throw new HttpError(404, 'This product is no longer available.', 'PRODUCT_NOT_FOUND');
  const { data: profile } = p.discord_user_id
    ? await sb.from('profiles').select('id, wallet_balance_tnd').eq('discord_id', String(p.discord_user_id)).maybeSingle()
    : { data: null };
  const { data: st } = await sb.from('store_settings').select('d17_number, flouci_id, sobflous_id, bank_rib, maintenance_mode').eq('id', 1).maybeSingle();
  const methods: string[] = [];
  if (st?.d17_number) methods.push('d17');
  if (st?.flouci_id) methods.push('flouci');
  if (st?.sobflous_id) methods.push('sobflous');
  if (st?.bank_rib) methods.push('bank');
  return { product, linked: !!profile, wallet_balance_tnd: profile ? Number(profile.wallet_balance_tnd) : 0, methods, maintenance: !!st?.maintenance_mode };
}

async function shopOrder(p: any) {
  const { data, error } = await sb.rpc('discord_place_order', {
    p_discord_id: String(p.discord_user_id), p_variant_id: String(p.variant_id), p_target: p.target ?? {},
    p_method: String(p.method), p_promo: p.promo ?? null,
  });
  if (error) shopError(error);
  return data;
}

async function shopChannel(p: any) {
  const { data } = await sb.rpc('discord_ticket_channel', { p_ticket_id: String(p.ticket_id) });
  return { channel_id: data ?? null };
}

async function shopChannelOrder(p: any) {
  const { data } = await sb.rpc('discord_channel_order', { p_channel_id: String(p.channel_id) });
  return { order: data ?? null };
}

async function shopProof(p: any) {
  const { data: profile } = await sb.from('profiles').select('id').eq('discord_id', String(p.discord_user_id)).maybeSingle();
  if (!profile) throw new HttpError(403, SHOP_ERRORS.NOT_LINKED, 'NOT_LINKED');
  let url: URL;
  try { url = new URL(String(p.image_url)); } catch { throw new HttpError(400, SHOP_ERRORS.INVALID_PROOF, 'INVALID_PROOF'); }
  if (url.protocol !== 'https:' || !['cdn.discordapp.com', 'media.discordapp.net'].includes(url.hostname)) {
    throw new HttpError(400, SHOP_ERRORS.INVALID_PROOF, 'INVALID_PROOF');
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const type = (res.headers.get('content-type') ?? '').split(';')[0];
  const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string, string>)[type];
  if (!res.ok || !ext) throw new HttpError(400, 'Please upload a PNG, JPG or WebP screenshot.', 'INVALID_PROOF');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > 5 * 1024 * 1024) throw new HttpError(400, 'The screenshot is bigger than 5 MB.', 'INVALID_PROOF');
  const path = `${profile.id}/${String(p.order_id)}-${Date.now()}.${ext}`;
  const up = await sb.storage.from('payment-receipts').upload(path, bytes, { contentType: type });
  if (up.error) throw up.error;
  const { data, error } = await sb.rpc('discord_submit_proof', {
    p_discord_id: String(p.discord_user_id), p_order_id: String(p.order_id), p_reference: String(p.reference ?? ''), p_proof_path: path,
  });
  if (error) {
    await sb.storage.from('payment-receipts').remove([path]).catch(() => {});
    shopError(error);
  }
  return data;
}

const cleanRpcError = (m: string) => {
  const map: Record<string, string> = {
    ORDER_FINAL: 'This order is already finalised.', ORDER_NOT_FOUND: 'Order not found.',
    PAYMENT_NOT_SUBMITTED: 'The customer has not submitted a payment yet.', OUT_OF_STOCK: 'Not enough keys in stock — import more keys first.',
    TOPUP_ALREADY_REVIEWED: 'This top-up was already reviewed.', FORBIDDEN: 'You are not allowed to do that.',
  };
  const hit = Object.keys(map).find((k) => m.includes(k));
  return hit ? map[hit] : m;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!isInternal(req)) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.action) return json({ error: 'bad_request' }, 400);
  try {
    switch (body.action) {
      case 'ping': return json({ ok: true });
      case 'ticket_precheck': return json(await ticketPrecheck(body));
      case 'create_ticket': return json(await createTicket(body));
      case 'relay_message': return json(await relayMessage(body));
      case 'balance': return json(await balance(body));
      case 'deliver': return json(await deliver(body));
      case 'order_decision': return json(await orderDecision(body));
      case 'topup_decision': return json(await topupDecision(body));
      case 'close_ticket': return json(await closeTicket(body));
      case 'bot_config': return json(await botConfig());
      case 'shop_list': return json(await shopList(body));
      case 'shop_create_product': return json(await shopCreateProduct(body));
      case 'shop_sync': return json(await shopSync(body));
      case 'shop_stock_sync': return json(await syncStockPosts());
      case 'supplier_sync': return json(await checkSuppliers());
      case 'shop_product': return json(await shopProduct(body));
      case 'shop_order': return json(await shopOrder(body));
      case 'shop_channel': return json(await shopChannel(body));
      case 'shop_channel_order': return json(await shopChannelOrder(body));
      case 'shop_proof': return json(await shopProof(body));
      default: return json({ error: 'unknown_action' }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error('bot-webhook-receiver error', body.action, e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
