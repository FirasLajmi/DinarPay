// Live supplier stock: reads the public product page of each option that has a supplier link
// and copies "In stock / Out of stock" (and the price) into the database. Only page text is read, one request per link.
import { db } from './common.ts';

const sb = db();

const hostOk = (url: string) => {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    if (u.protocol !== 'https:') return false;
    if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || h.startsWith('[')) return false;   // no IP addresses
    return true;
  } catch { return false; }
};

const textOf = (html: string) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

export type Reading = { in_stock: boolean | null; price: number | null; note: string };

export function readSupplierPage(status: number, html: string): Reading {
  if (status === 404 || status === 410) return { in_stock: false, price: null, note: 'Page not found: treated as out of stock' };
  if (status >= 400) return { in_stock: null, price: null, note: `Supplier site answered ${status}: kept the last known state` };
  const text = textOf(html);
  const price = (() => { const m = text.match(/(\d{1,6}(?:[.,]\d{1,2})?)\s*\$/); return m ? Number(m[1].replace(',', '.')) : null; })();
  if (/\b(out of stock|sold out|not in stock|rupture de stock)\b/i.test(text)) return { in_stock: false, price, note: 'Supplier says out of stock' };
  if (/\bin stock\b/i.test(text)) return { in_stock: true, price, note: 'Supplier says in stock' };
  return { in_stock: null, price, note: 'No stock text found on the page: kept the last known state' };
}

async function readOne(url: string): Promise<Reading> {
  if (!hostOk(url)) return { in_stock: null, price: null, note: 'Link is not allowed (needs a public https address)' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'DinarPayStockCheck/1.0', Accept: 'text/html' } });
    if (!hostOk(res.url || url)) return { in_stock: null, price: null, note: 'Redirected somewhere that is not allowed' };
    const html = (await res.text()).slice(0, 600_000);
    return readSupplierPage(res.status, html);
  } catch (e) {
    return { in_stock: null, price: null, note: `Could not reach the supplier: ${(e as Error).name === 'AbortError' ? 'timeout' : 'network error'}` };
  } finally { clearTimeout(timer); }
}

/** Checks the options that have a supplier link. By default only the ones not checked in the last 15 minutes (oldest first, max 25). */
export async function checkSuppliers(opts: { variantIds?: string[]; force?: boolean; max?: number } = {}): Promise<{ checked: number; changed: string[]; unknown: number }> {
  let q = sb.from('product_variants').select('id, name, supplier_url, supplier_in_stock, supplier_checked_at').eq('is_active', true).not('supplier_url', 'is', null);
  if (opts.variantIds?.length) q = q.in('id', opts.variantIds.slice(0, 60));
  else if (!opts.force) q = q.or(`supplier_checked_at.is.null,supplier_checked_at.lt.${new Date(Date.now() - 15 * 60_000).toISOString()}`);
  const { data, error } = await q.order('supplier_checked_at', { ascending: true, nullsFirst: true }).limit(opts.max ?? 25);
  if (error) { console.error('checkSuppliers', error.message); return { checked: 0, changed: [], unknown: 0 }; }
  const changed: string[] = []; let unknown = 0;
  for (const v of data ?? []) {
    const r = await readOne(String(v.supplier_url));
    const patch: Record<string, unknown> = { supplier_checked_at: new Date().toISOString(), supplier_note: r.note };
    if (r.in_stock !== null) patch.supplier_in_stock = r.in_stock; else unknown++;
    if (r.price !== null) patch.supplier_price_usd = r.price;
    await sb.from('product_variants').update(patch).eq('id', v.id);
    if (r.in_stock !== null && r.in_stock !== v.supplier_in_stock) changed.push(`${v.name}: ${r.in_stock ? 'in stock' : 'out of stock'}`);
    await new Promise((ok) => setTimeout(ok, 400));   // be gentle with the supplier site
  }
  return { checked: (data ?? []).length, changed, unknown };
}
