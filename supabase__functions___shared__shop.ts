// Shared shop helpers: product cards for Discord and one-channel-per-product building.
import { db, env } from './common.ts';
import { COLORS, discord, logEvent, postMessage } from './discord.ts';

export class ShopError extends Error { constructor(m: string, public code = 'BAD_REQUEST') { super(m); } }

const sb = db();
const guild = () => env('DISCORD_GUILD_ID');
const dt = (n: number) => `${Number(n).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} DT`;
/** variant id -> { units (null = no limit), in_stock, low } from the database (instant keys, manual stock and "supplier out"). */
export async function stockLevels(): Promise<Map<string, { units: number | null; in_stock: boolean; low: boolean }>> {
  const { data, error } = await sb.rpc('variant_stock_levels');
  const m = new Map<string, { units: number | null; in_stock: boolean; low: boolean }>();
  if (error) { console.error('variant_stock_levels', error.message); return m; }   // migration 013 not run yet: treat as in stock
  for (const r of (data ?? []) as any[]) m.set(r.variant_id, { units: r.units, in_stock: r.in_stock, low: r.low });
  return m;
}
const validHttps = (v: unknown) => typeof v === 'string' && /^https:\/\/[^\s]+$/i.test(v);

export async function listing(productIds?: string[], category?: string) {
  let q = sb.from('products').select('id, title, description, category, image_url, product_variants(id, name, price_tnd, delivery_type, is_active)')
    .eq('is_active', true).order('sort_order').order('created_at');
  if (productIds?.length) q = q.in('id', productIds);
  if (category) q = q.eq('category', category);
  const { data, error } = await q.limit(40);
  if (error) throw error;
  const levels = await stockLevels();
  const out = [];
  for (const p of data ?? []) {
    const variants = [];
    for (const v of (p.product_variants ?? []).filter((x: any) => x.is_active)) {
      const lv = levels.get(v.id);
      variants.push({ name: v.name, price: Number(v.price_tnd), in_stock: lv ? lv.in_stock : true, low: lv?.low === true, units: lv?.units ?? null });
    }
    variants.sort((a, b) => a.price - b.price);
    const inStock = variants.some((v) => v.in_stock);
    const lowStock = inStock && variants.every((v) => !v.in_stock || v.low);
    const embeds: any[] = [{
      title: p.title, color: COLORS.brand,
      description: String(p.description || 'Digital product delivered by Dinar Pay.').slice(0, 1800),
      fields: [{ name: 'Category', value: p.category, inline: true }, { name: 'Status', value: !inStock ? 'Out of stock' : lowStock ? 'Low stock' : 'In stock', inline: true }],
      footer: { text: `Product ID: ${String(p.id).slice(0, 6)}` },
      ...(validHttps(p.image_url) ? { image: { url: p.image_url } } : {}),
    }, {
      title: 'Variants', color: COLORS.emerald,
      description: (variants.length ? variants.map((v) => `• ${v.name} — ${dt(v.price)}${!v.in_stock ? ' (out of stock)' : v.low ? ` (only ${v.units} left)` : ''}`).join('\n') : 'No options available right now.').slice(0, 3900),
    }];
    out.push({ product_id: p.id, title: p.title, embeds, components: [{ type: 1, components: [{ type: 2, style: 3, label: 'Buy', custom_id: `buy:${p.id}`, disabled: !inStock }] }] });
  }
  return out;
}



export async function record(kind: string, msg: any, title: string | null, actor: string | null, productId?: string | null) {
  if (!msg?.id) return;
  await sb.from('discord_posts').insert({ channel_id: msg.channel_id, message_id: msg.id, kind, title, product_id: productId ?? null, created_by: actor }).then(() => {}, () => {});
}


/** Makes one read-only channel per product (inside a Discord category per product category) and posts its Buy card. Already-posted products are skipped. */
export async function buildShop(ids: string[], actor: string | null, names: Record<string, string> = {}) {
      const norm = (x: string) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '');
      const chName = (x: string) => String(x).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'product';
      const [all, me] = await Promise.all([discord('GET', `/guilds/${guild()}/channels`), discord('GET', '/users/@me')]);
      const chans = all as any[];
      const lock = [
        { id: guild(), type: 0, allow: '0', deny: String((1n << 11n) | (1n << 35n) | (1n << 36n)) },          // members: no typing, no threads
        { id: (me as any).id, type: 1, allow: String((1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)), deny: '0' }, // bot: view, send, embed, history
      ];
      const catIdFor = async (name: string) => {
        const found = chans.find((c) => c.type === 4 && norm(c.name) === norm(name));
        if (found) return found.id as string;
        const created = await discord('POST', `/guilds/${guild()}/channels`, { name: name.slice(0, 90), type: 4 });
        chans.push(created);
        return created.id as string;
      };
      const list = await listing(ids);
      const { data: prods } = await sb.from('products').select('id, category').in('id', ids);
      const catOf = new Map((prods ?? []).map((p: any) => [p.id, String(p.category)]));
      const done: string[] = [], skipped: string[] = [], failed: string[] = [];
      for (const { product_id, title, ...payload } of list) {
        try {
          const { data: old } = await sb.from('discord_posts').select('id, channel_id').eq('product_id', product_id).eq('kind', 'product').limit(5);
          let exists = false;
          for (const o of old ?? []) {
            const alive = await discord('GET', `/channels/${o.channel_id}`).then(() => true, () => false);
            if (alive) exists = true; else await sb.from('discord_posts').delete().eq('id', o.id);
          }
          if (exists) { skipped.push(title); continue; }
          const parent = await catIdFor(catOf.get(product_id) || 'shop');
          const ch = await discord('POST', `/guilds/${guild()}/channels`, { name: chName(names[product_id] || title), type: 0, parent_id: parent, topic: `Buy ${title} with the button below`.slice(0, 1000), permission_overwrites: lock });
          chans.push(ch);
          await record('product', await postMessage(ch.id, payload), title, actor, product_id);
          done.push(title);
        } catch (e) {
          console.error('build_shop', title, (e as Error).message);
          failed.push(title);
        }
      }
  return { done, skipped, failed };
}

/** Active products that have no live product post yet (candidates for auto-posting). */
export async function unpostedProductIds(limit = 4): Promise<string[]> {
  const [{ data: prods0 }, { data: posts }] = await Promise.all([
    sb.from('products').select('id, product_variants(id, is_active)').eq('is_active', true).order('created_at'),
    sb.from('discord_posts').select('product_id').eq('kind', 'product'),
  ]);
  // wait until the product has at least one active option, so the card is not posted half-finished
  const prods = (prods0 ?? []).filter((p: any) => (p.product_variants ?? []).some((v: any) => v.is_active));
  const posted = new Set((posts ?? []).map((p: any) => p.product_id));
  return prods.map((p: any) => p.id).filter((id: string) => !posted.has(id)).slice(0, limit);
}

/** Creates a product with its options. Delivery is manual top-up; instant keys are added in the website Inventory. */
export async function createProduct(p: any) {
  const title = String(p.title ?? '').trim().slice(0, 120);
  if (title.length < 2) throw new ShopError('Give the product a name.', 'BAD_TITLE');
  const { data: cats } = await sb.from('categories').select('name').eq('is_active', true);
  const names = (cats ?? []).map((c: any) => String(c.name));
  const want = String(p.category ?? '').trim().toLowerCase();
  const category = names.find((n) => n.toLowerCase() === want);
  if (!category) throw new ShopError(`Category must be one of: ${names.join(', ')}.`, 'BAD_CATEGORY');
  const variants: { name: string; price: number }[] = [];
  for (const line of String(p.variants ?? '').split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split('|').map((x) => x.trim());
    const price = Number((parts[1] ?? '').replace(',', '.').replace(/[^0-9.]/g, ''));
    if (parts.length < 2 || !parts[0] || !Number.isFinite(price) || price < 0) throw new ShopError(`Bad option line: "${t.slice(0, 60)}". Write it like: 110 Diamond | 4.9`, 'BAD_VARIANT');
    variants.push({ name: parts[0].slice(0, 120), price: Math.round(price * 100) / 100 });
  }
  if (!variants.length) throw new ShopError('Add at least one option, one per line, like: 110 Diamond | 4.9', 'NO_VARIANTS');
  if (variants.length > 12) throw new ShopError('Maximum 12 options.', 'TOO_MANY');
  const image = String(p.image_url ?? '').trim();
  const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'product';
  const { data: prod, error } = await sb.from('products').insert({
    title, slug: `${base}-${crypto.randomUUID().slice(0, 4)}`, category,
    description: String(p.description ?? '').trim().slice(0, 1500) || null,
    image_url: /^https:\/\/\S+$/i.test(image) ? image : null,
  }).select('id').single();
  if (error) throw error;
  const { error: ve } = await sb.from('product_variants').insert(variants.map((v) => ({ product_id: prod.id, name: v.name, price_tnd: v.price, delivery_type: 'manual_topup' })));
  if (ve) { await sb.from('products').delete().eq('id', prod.id); throw ve; }
  await logEvent('admin', { title: '🆕 Product added', panelPath: '/admin/inventory', fields: [{ name: 'Product', value: title, inline: true }, { name: 'Category', value: category, inline: true }, { name: 'Options', value: String(variants.length), inline: true }] });
  return { product_id: prod.id, title };
}


/**
 * Keeps the product cards in Discord honest. For every posted product it remembers what stock each option showed
 * (ok / low:N / out). When that changes the card is edited and a line goes to the activity log.
 * The first time a post is seen its state is only stored, nothing is edited.
 */
export async function syncStockPosts(): Promise<{ checked: number; updated: string[] }> {
  const { data: posts } = await sb.from('discord_posts').select('id, channel_id, message_id, product_id, stock_state').eq('kind', 'product').not('product_id', 'is', null).limit(200);
  if (!posts?.length) return { checked: 0, updated: [] };
  const levels = await stockLevels();
  if (!levels.size) return { checked: 0, updated: [] };
  const { data: variants } = await sb.from('product_variants').select('id, product_id, name, is_active').in('product_id', [...new Set(posts.map((p: any) => p.product_id))]);
  const { data: prods } = await sb.from('products').select('id, title').in('id', [...new Set(posts.map((p: any) => p.product_id))]);
  const titleOf = new Map((prods ?? []).map((p: any) => [p.id, p.title]));
  const stateOf = (l?: { units: number | null; in_stock: boolean; low: boolean }) => !l ? 'ok' : !l.in_stock ? 'out' : l.low ? `low:${l.units}` : 'ok';
  const updated: string[] = [];
  for (const post of posts as any[]) {
    const mine = (variants ?? []).filter((v: any) => v.product_id === post.product_id && v.is_active);
    const now: Record<string, string> = {};
    for (const v of mine) now[v.id] = stateOf(levels.get(v.id));
    const before = (post.stock_state ?? null) as Record<string, string> | null;
    if (before && JSON.stringify(before) === JSON.stringify(now)) continue;
    if (before) {
      try {
        const [fresh] = await listing([post.product_id]);
        if (fresh) {
          const { product_id: _p, title: _t, ...payload } = fresh;
          await discord('PATCH', `/channels/${post.channel_id}/messages/${post.message_id}`, payload);
        }
      } catch (e) {
        console.error('syncStockPosts patch', (e as Error).message);
        if (String((e as Error).message).includes('404')) await sb.from('discord_posts').delete().eq('id', post.id);
        continue;   // try again next round
      }
      for (const v of mine) {
        const a = before[v.id] ?? 'ok', b = now[v.id];
        if (a === b) continue;
        const name = `${titleOf.get(post.product_id) ?? 'Product'} — ${v.name}`;
        if (b === 'out') await logEvent('orders', { title: '🚫 Out of stock', color: COLORS.crimson, panelPath: '/admin/inventory', fields: [{ name: 'Option', value: name, inline: false }] });
        else if (b.startsWith('low') && !a.startsWith('low')) await logEvent('orders', { title: '⚠️ Low stock', color: 0xf59e0b, panelPath: '/admin/inventory', fields: [{ name: 'Option', value: name, inline: false }, { name: 'Left', value: b.slice(4), inline: true }] });
        else if (b === 'ok' && a === 'out') await logEvent('orders', { title: '✅ Back in stock', color: COLORS.emerald, panelPath: '/admin/inventory', fields: [{ name: 'Option', value: name, inline: false }] });
      }
      updated.push(String(titleOf.get(post.product_id) ?? post.product_id));
    }
    await sb.from('discord_posts').update({ stock_state: now }).eq('id', post.id);
  }
  return { checked: posts.length, updated };
}
