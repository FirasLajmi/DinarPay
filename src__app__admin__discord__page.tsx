'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Hash, Loader2, Store, Plus, ScrollText, Megaphone, RefreshCw, Settings2, ShieldAlert, ShoppingBag, Trash2, UserCog, Users } from 'lucide-react';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { friendlyError } from '@/lib/utils';

type Channel = { id: string; name: string; category: string | null };
type Role = { id: string; name: string; managed: boolean; safe: boolean };
type Cat = { id: string; name: string };
type Overview = { categories: Cat[]; guild: { name: string; members: number; online: number; icon: string | null }; channels: Channel[]; roles: Role[] };
type Config = {
  tickets_category_id: string | null; admin_orders_channel_id: string | null; ticket_logs_channel_id: string | null; staff_role_id: string | null;
  welcome_channel_id: string | null; welcome_message: string | null; auto_role_id: string | null; customer_role_id: string | null;
  vip_role_iron: string | null; vip_role_gold: string | null; vip_role_ascendant: string | null; vip_role_radiant: string | null;
  auto_post_products?: boolean; tickets_enabled?: boolean; max_open_tickets?: number; ticket_welcome_message?: string | null; panel_title?: string | null; panel_description?: string | null;
  ticket_categories?: TicketCat[]; log_channel_id?: string | null; log_events?: { tickets: boolean; orders: boolean; admin: boolean };
};
type TicketCat = { key: string; label: string; subject: string; kind: 'order' | 'custom_usd' | 'general'; enabled: boolean };
type Post = { id: string; channel_id: string; kind: string; title: string | null; created_at: string };
type Prod = { id: string; title: string; category: string };

// Starting points only: the prices are rough estimates in TND. Change them in the form, or later in Inventory.
const TEMPLATES: { title: string; category: string; options: string }[] = [
  { title: 'Valorant Points', category: 'Games', options: '475 VP | 18\n1000 VP | 36\n2050 VP | 72\n3650 VP | 125\n5350 VP | 182\n11000 VP | 360' },
  { title: 'League of Legends RP', category: 'Games', options: '575 RP | 18\n1380 RP | 40\n2800 RP | 80' },
  { title: 'Free Fire Diamonds', category: 'Games', options: '110 Diamond | 5\n231 Diamond | 9\n583 Diamond | 20\n1188 Diamond | 39\n2420 Diamond | 78' },
  { title: 'Robux', category: 'Games', options: '400 Robux | 18\n800 Robux | 36\n1700 Robux | 72' },
  { title: 'Steam Wallet Card', category: 'Gift Cards', options: '$5 | 18\n$10 | 36\n$20 | 72\n$50 | 180' },
  { title: 'PlayStation Card US', category: 'Gift Cards', options: '$10 | 36\n$25 | 90\n$50 | 180' },
  { title: 'Apple Gift Card US', category: 'Gift Cards', options: '$10 | 36\n$25 | 90\n$50 | 180' },
  { title: 'Netflix Premium', category: 'Streaming', options: '1 Month | 25\n3 Months | 70' },
  { title: 'Spotify Premium', category: 'Streaming', options: '1 Month | 12\n3 Months | 33' },
  { title: 'ChatGPT Plus', category: 'AI Tools', options: '1 Month | 75' },
  { title: 'Claude Pro', category: 'AI Tools', options: '1 Month | 75' },
  { title: 'Discord Nitro', category: 'Subscriptions', options: '1 Month | 28\n1 Year | 250' },
];

export default function AdminDiscordPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [cfg, setCfg] = useState<Config | null>(null);
  const [products, setProducts] = useState<Prod[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [posts, setPosts] = useState<Post[] | null>(null);
  const loadPosts = useCallback(() => sb.from('discord_posts').select('id, channel_id, kind, title, created_at').order('created_at', { ascending: false }).limit(30)
    .then(({ data }) => setPosts((data as Post[]) ?? [])), [sb]);

  async function call<T = unknown>(body: Record<string, unknown>, ok?: string): Promise<T | null> {
    setBusy(String(body.action));
    const { data, error } = await sb.functions.invoke('discord-admin', { body });
    setBusy('');
    if (error) {
      let msg = 'Could not reach the Discord function. Deploy it first (see the box above).';
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
      toast.error(msg);
      return null;
    }
    if (ok) toast.success(ok);
    loadPosts();
    return data as T;
  }

  const load = useCallback(async () => {
    const { data, error } = await sb.functions.invoke('discord-admin', { body: { action: 'overview' } });
    if (error) {
      let msg = 'The Discord function is not deployed yet.';
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
      setErr(msg);
    } else { setOv(data as Overview); setErr(''); }
  }, [sb]);

  useEffect(() => {
    load();
    loadPosts();
    sb.from('discord_config').select('*').eq('id', 1).maybeSingle().then(({ data, error }) => {
      if (error) toast.error('Run 006_discord_admin.sql in Supabase first.');
      setCfg((data as Config) ?? { tickets_category_id: null, admin_orders_channel_id: null, ticket_logs_channel_id: null, staff_role_id: null, welcome_channel_id: null, welcome_message: null, auto_role_id: null, customer_role_id: null, vip_role_iron: null, vip_role_gold: null, vip_role_ascendant: null, vip_role_radiant: null });
    });
    sb.from('products').select('id, title, category').eq('is_active', true).order('title').then(({ data }) => setProducts((data as Prod[]) ?? []));
    sb.from('categories').select('name').order('sort_order').then(({ data }) => setCats(((data as { name: string }[]) ?? []).map((c) => c.name)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sb]);

  // ---- local form state
  const [an, setAn] = useState({ channel_id: '', title: '', message: '', ping: 'none', role_id: '', image_url: '' });
  const [shop, setShop] = useState({ channel_id: '', product_id: '', category: '' });
  const [panelCh, setPanelCh] = useState('');
  const [rp, setRp] = useState<{ channel_id: string; title: string; role_ids: string[] }>({ channel_id: '', title: 'Pick your roles', role_ids: [] });
  const [mod, setMod] = useState({ type: 'timeout', user_id: '', minutes: 60, reason: '' });

  const [progress, setProgress] = useState('');
  const PRESET_ROLES = [
    { key: 'ceo', name: 'CEO', color: '#f59e0b', hoist: true },
    { key: 'staff', name: 'Staff', color: '#3b66d6', hoist: true },
    { key: 'support', name: 'Ticket Support', color: '#06b6d4', hoist: true },
    { key: 'verified', name: 'Client Verified', color: '#10b981', hoist: false },
  ];
  const [roleList, setRoleList] = useState(PRESET_ROLES.map((r) => ({ ...r, on: true })));
  const [pr, setPr] = useState({ title: '', category: '', variants: '', description: '', image_url: '', channel_id: '' });
  const catName = (n: string) => cats.find((c) => c.toLowerCase() === n.toLowerCase()) ?? '';
  const nice = (n: string) => n.replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()).trim();
  const flat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const guessTemplate = (chan: string) => TEMPLATES.find((t) => flat(chan).includes(flat(t.title)) || flat(t.title).includes(flat(chan)) && flat(chan).length > 3);
  type Row = { id: string; on: boolean; title: string; category: string; options: string };
  const [rows, setRows] = useState<Record<string, Row>>({});
  const setRow = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  async function linkChannels() {
    const list = Object.values(rows).filter((r) => r.on);
    if (!list.length) return;
    if (!confirm(`Add ${list.length} product(s) to the website and put the Buy button in ${list.length === 1 ? 'that channel' : 'those channels'}? No channels are created or changed.`)) return;
    const bad: string[] = []; let ok = 0;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      setProgress(`Adding ${i + 1} of ${list.length}: ${r.title}`);
      const res = await call({ action: 'add_product', channel_id: r.id, title: r.title, category: r.category, variants: r.options });
      if (res) { ok++; setRow(r.id, { on: false }); } else bad.push(r.title);
    }
    setProgress('');
    if (bad.length) toast.error(`${ok} done. Not done: ${bad.join(', ')}. Check the category and the options of those.`);
    else toast.success(`${ok} product(s) added to the website and the Buy button posted. Check the prices in Inventory.`);
  }
  const [nc, setNc] = useState({ name: '', parent_id: '', read_only: false });
  async function buildShop() {
    if (!confirm('Create a read-only channel for every active product (inside a category per product category) and post the Buy cards? Products that already have a channel are skipped.')) return;
    const { data } = await sb.from('products').select('id').eq('is_active', true).order('sort_order').order('created_at');
    const ids = ((data as { id: string }[]) ?? []).map((p) => p.id);
    if (!ids.length) return toast.error('You have no active products.');
    const tot = { done: 0, skipped: 0, failed: [] as string[] };
    for (let i = 0; i < ids.length; i += 4) {
      setProgress(`Building… ${Math.min(i, ids.length)} of ${ids.length}`);
      const r = await call<{ done: string[]; skipped: string[]; failed: string[] }>({ action: 'build_shop', product_ids: ids.slice(i, i + 4) });
      if (!r) { setProgress(''); return; }
      tot.done += r.done.length; tot.skipped += r.skipped.length; tot.failed.push(...r.failed);
    }
    setProgress('');
    await load();
    if (tot.failed.length) toast.error(`${tot.done} built, ${tot.failed.length} failed: ${tot.failed.slice(0, 3).join(', ')}. Check the bot permissions (Manage Channels) and run it again.`);
    else toast.success(`${tot.done} channels built, ${tot.skipped} already existed.`);
  }
  async function refreshAll() {
    const { data } = await sb.from('discord_posts').select('id').eq('kind', 'product');
    const list = (data as { id: string }[]) ?? [];
    if (!list.length) return toast.error('No product posts yet. Build the shop first.');
    for (let i = 0; i < list.length; i++) {
      setProgress(`Updating ${i + 1} of ${list.length}`);
      if (!(await call({ action: 'refresh_post', post_id: list[i].id }))) { setProgress(''); return; }
    }
    setProgress('');
    toast.success(`${list.length} posts updated with the latest prices and stock.`);
  }

  async function saveCfg() {
    if (!cfg) return;
    setBusy('cfg');
    const clean = Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() || null) : v]));
    const { error } = await sb.from('discord_config').update({ ...clean, updated_at: new Date().toISOString() }).eq('id', 1);
    setBusy('');
    if (error) return toast.error(error.message.includes('column') ? 'Run 009_discord_setup.sql and 010_ticket_system.sql in Supabase first.' : friendlyError(error));
    toast.success('Saved. The bot uses it within 30 seconds.');
  }

  if (!cfg) return <Skeleton className="h-96" />;
  const channels = ov?.channels ?? [];
  const roles = ov?.roles ?? [];
  const chSelect = (value: string, onChange: (v: string) => void, allowEmpty = false) => (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allowEmpty ? 'None' : 'Choose a channel'}</option>
      {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}{c.category ? `  ·  ${c.category}` : ''}</option>)}
    </select>
  );
  const roleSelect = (value: string | null, onChange: (v: string) => void, safeOnly = false) => (
    <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">None</option>
      {roles.filter((r) => !r.managed && (!safeOnly || r.safe)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
  );
  const setC = (k: Exclude<keyof Config, 'tickets_enabled' | 'auto_post_products' | 'max_open_tickets' | 'ticket_categories' | 'log_events'>, v: string) => setCfg({ ...cfg, [k]: v });
  const tcats: TicketCat[] = cfg.ticket_categories ?? [
    { key: 'order', label: '🛒 Order Support', subject: 'Order support', kind: 'order', enabled: true },
    { key: 'usd', label: '💵 Custom USD', subject: 'Custom USD request', kind: 'custom_usd', enabled: true },
    { key: 'general', label: '❓ General Help', subject: 'General help', kind: 'general', enabled: true },
    { key: 'custom_help', label: '🛠️ Custom Help', subject: 'Custom help request', kind: 'custom_help', enabled: true },
  ];
  const setCats2 = (list: TicketCat[]) => setCfg({ ...cfg, ticket_categories: list });
  const editCat = (i: number, patch: Partial<TicketCat>) => setCats2(tcats.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  const logEv = cfg.log_events ?? { tickets: true, orders: true, admin: true };
  const Spin = ({ a }: { a: string }) => (busy === a ? <Loader2 className="h-4 w-4 animate-spin" /> : null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Discord</h1>
        <p className="text-sm text-zinc-400">Control your Discord server and the bot from here. The bot must be running for buttons to work.</p>
      </div>

      {err ? (
        <section className="card space-y-2 border-amber-300 p-4">
          <h2 className="font-display font-bold">Connect the Discord panel</h2>
          <p className="text-sm text-zinc-300">{err}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-400">
            <li>Run <code>006_discord_admin.sql</code> in Supabase → SQL Editor.</li>
            <li>In PowerShell, in your project folder: <code>npx.cmd supabase functions deploy discord-admin --no-verify-jwt</code></li>
            <li>Make sure the Discord secrets are set (<code>DISCORD_BOT_TOKEN</code>, <code>DISCORD_GUILD_ID</code>), then refresh this page.</li>
          </ol>
          <button className="btn-ghost btn-sm" onClick={load}>Try again</button>
        </section>
      ) : !ov ? <Skeleton className="h-24" /> : (
        <section className="card flex items-center gap-4 p-4">
          {ov.guild.icon && /* eslint-disable-next-line @next/next/no-img-element */ <img src={ov.guild.icon} alt="" className="h-12 w-12 rounded-xl" />}
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold">{ov.guild.name}</p>
            <p className="text-sm text-zinc-400"><Users className="mr-1 inline h-3.5 w-3.5" />{ov.guild.members} members · {ov.guild.online} online · {channels.length} channels · {roles.length} roles</p>
          </div>
          <button className="btn-ghost btn-sm" onClick={load}>Refresh</button>
        </section>
      )}

      <Card icon={<Settings2 className="h-4 w-4" />} title="Bot setup (tickets and orders)">
        <p className="text-sm text-zinc-400">The bot needs these four things. Pick them here, or let the website create what is missing in your server.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tickets category (ticket channels open inside it)">
            <select className="input" value={cfg.tickets_category_id ?? ''} onChange={(e) => setC('tickets_category_id', e.target.value)}>
              <option value="">Not set</option>{(ov?.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Staff role (can see every ticket)">{roleSelect(cfg.staff_role_id, (v) => setC('staff_role_id', v))}</Field>
          <Field label="#admin-orders (payment screenshots with Approve / Reject)">{chSelect(cfg.admin_orders_channel_id ?? '', (v) => setC('admin_orders_channel_id', v), true)}</Field>
          <Field label="#ticket-logs (closed ticket transcripts)">{chSelect(cfg.ticket_logs_channel_id ?? '', (v) => setC('ticket_logs_channel_id', v), true)}</Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy} onClick={saveCfg}><Spin a="cfg" />Save</button>
          <button className="btn-ghost" disabled={!!busy || !!err} onClick={async () => {
            const r = await call<{ created: string[]; found: string[] }>({ action: 'setup_server' });
            if (!r) return;
            toast.success(r.created.length ? `Created: ${r.created.join(', ')}` : 'Everything was found, nothing new to create');
            await load();
            const { data } = await sb.from('discord_config').select('*').eq('id', 1).maybeSingle();
            if (data) setCfg(data as Config);
          }}><Spin a="setup_server" />Find or create them for me</button>
        </div>
        <p className="text-xs text-zinc-500">Empty slots are filled by finding channels with the usual names (Tickets, admin-orders, ticket-logs, Staff) or creating them, private to staff. Nothing you already set is changed. The bot uses the new values within 30 seconds.</p>
      </Card>

      <Card icon={<Store className="h-4 w-4" />} title="Optional: build NEW product channels">
        <p className="text-sm text-zinc-400">Only use this if you want new channels. It makes a channel for every product, grouped in a category per product category, and posts the card with its green Buy button. Members can read and press Buy but cannot type in these channels.</p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary" disabled={!!busy || !!progress || !!err} onClick={buildShop}>{progress.startsWith('Building') && <Loader2 className="h-4 w-4 animate-spin" />}Build my shop</button>
          <button className="btn-ghost" disabled={!!busy || !!progress || !!err} onClick={refreshAll}>{progress.startsWith('Updating') && <Loader2 className="h-4 w-4 animate-spin" />}Update all prices and stock</button>
          {progress && <span className="text-sm text-zinc-400">{progress}</span>}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={cfg.auto_post_products === true} onChange={(e) => setCfg({ ...cfg, auto_post_products: e.target.checked })} />
          <span>Post new products to Discord automatically. A product you add on the website gets its channel within a minute, once it has at least one option. The bot must be running.</span>
        </label>
        <button className="btn-ghost btn-sm" disabled={!!busy} onClick={saveCfg}><Spin a="cfg" />Save this choice</button>
        <p className="text-xs text-zinc-500">The other direction works too: staff type <code>/add-product</code> in Discord and the product is created on the website and in Discord. Run Build my shop again any time you add products: only the new ones get a channel. The bot needs the Manage Channels permission. Keep this page open until it finishes.</p>
      </Card>

      <Card icon={<Crown className="h-4 w-4" />} title="Server roles">
        <p className="text-sm text-zinc-400">Create the roles your server needs in one click. Roles that already exist are kept. Staff becomes the ticket staff role and Client Verified becomes the customer role, only if you have not chosen them yet.</p>
        <div className="space-y-2">
          {roleList.map((r, i) => (
            <div key={r.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 p-2.5">
              <input type="checkbox" checked={r.on} onChange={(e) => setRoleList(roleList.map((x, n) => (n === i ? { ...x, on: e.target.checked } : x)))} aria-label={`Create ${r.name}`} />
              <input type="color" value={r.color} onChange={(e) => setRoleList(roleList.map((x, n) => (n === i ? { ...x, color: e.target.value } : x)))} className="h-8 w-10 cursor-pointer rounded" aria-label="Role colour" />
              <input className="input min-w-40 flex-1" maxLength={60} value={r.name} onChange={(e) => setRoleList(roleList.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} />
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={r.hoist} onChange={(e) => setRoleList(roleList.map((x, n) => (n === i ? { ...x, hoist: e.target.checked } : x)))} />Show apart in member list</label>
              {i >= PRESET_ROLES.length && <button className="btn-ghost btn-sm text-crimson" aria-label="Remove" onClick={() => setRoleList(roleList.filter((_, n) => n !== i))}><Trash2 className="h-3.5 w-3.5" /></button>}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost btn-sm" disabled={roleList.length >= 12} onClick={() => setRoleList([...roleList, { key: `x${roleList.length}`, name: 'New role', color: '#71717a', hoist: false, on: true }])}><Plus className="h-3.5 w-3.5" />Add another role</button>
          <button className="btn-primary" disabled={!!busy || !!err} onClick={async () => {
            const r = await call<{ created: string[]; found: string[]; saved: string[] }>({ action: 'create_roles', roles: roleList.filter((x) => x.on) });
            if (!r) return;
            toast.success(r.created.length ? `Created: ${r.created.join(', ')}` : 'All of them already exist');
            await load();
            const { data } = await sb.from('discord_config').select('*').eq('id', 1).maybeSingle();
            if (data) setCfg(data as Config);
          }}><Spin a="create_roles" />Create the roles</button>
        </div>
        <p className="text-xs text-zinc-500">New roles have no special powers. To give a role powers (for example CEO), open Discord → Server Settings → Roles. Keep the DinarPay bot role above them.</p>
      </Card>

      <Card icon={<Store className="h-4 w-4" />} title="Use my existing channels as products">
        <p className="text-sm text-zinc-400">Tick the channels that are products (for example #robux or #free-fire). For each one, the product is added to your website with its options and prices, and the green Buy button is posted in that channel. Buy opens a ticket, the customer sends the payment screenshot, and you press Approve or Reject. No channels are created or changed.</p>
        {!channels.length ? <p className="text-sm text-zinc-500">Channels will show here once the Discord panel is connected.</p> : (
          <div className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
            {channels.map((c) => {
              const row = rows[c.id];
              const on = !!row?.on;
              return (
                <div key={c.id} className="rounded-xl border border-white/10 p-2.5">
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={on} onChange={(e) => {
                      if (!row) {
                        const t = guessTemplate(c.name);
                        const guessCat = catName(t?.category ?? '') || cats.find((k) => c.category && flat(k) === flat(c.category)) || '';
                        setRows((r) => ({ ...r, [c.id]: { id: c.id, on: e.target.checked, title: t?.title ?? nice(c.name), category: guessCat, options: t?.options ?? '' } }));
                      } else setRow(c.id, { on: e.target.checked });
                    }} />
                    <span className="font-medium">#{c.name}</span>{c.category && <span className="text-xs text-zinc-500">{c.category}</span>}
                  </label>
                  {on && row && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <Field label="Product name"><input className="input" maxLength={120} value={row.title} onChange={(e) => setRow(c.id, { title: e.target.value })} /></Field>
                      <Field label="Website category">
                        <select className="input" value={row.category} onChange={(e) => setRow(c.id, { category: e.target.value })}>
                          <option value="">Choose a category</option>{cats.map((k) => <option key={k} value={k}>{k}</option>)}
                        </select>
                      </Field>
                      <div className="sm:col-span-2"><Field label="Options, one per line: name | price in DT (leave empty if the product is already on the website)"><textarea className="input min-h-20 font-mono text-sm" value={row.options} onChange={(e) => setRow(c.id, { options: e.target.value })} /></Field></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-ghost" onClick={() => {
            const allOn = channels.length > 0 && channels.every((c) => rows[c.id]?.on);
            setRows((r) => {
              const next = { ...r };
              for (const c of channels) {
                if (!next[c.id]) {
                  const t = guessTemplate(c.name);
                  next[c.id] = { id: c.id, on: false, title: t?.title ?? nice(c.name), category: catName(t?.category ?? '') || cats.find((k) => c.category && flat(k) === flat(c.category)) || '', options: t?.options ?? '' };
                }
                next[c.id] = { ...next[c.id], on: !allOn };
              }
              return next;
            });
          }}>Tick all / untick all</button>
          <button className="btn-primary" disabled={!!busy || !!progress || !!err || !Object.values(rows).some((r) => r.on)} onClick={linkChannels}>Add to website and post the Buy button</button>
          {progress.startsWith('Adding') && <span className="text-sm text-zinc-400">{progress}</span>}
        </div>
        <p className="text-xs text-zinc-500">Options and prices are filled in for well-known products (Valorant Points, Robux, Free Fire…). The prices are only estimates in TND: check them and change them before you press the button, or later in Inventory.</p>
      </Card>

      <Card icon={<Store className="h-4 w-4" />} title="Add one product by hand">
        <p className="text-sm text-zinc-400">Creates the product on your website. If you pick one of your existing channels, the product card with the green Buy button is posted there. Nothing else is created in Discord.</p>
        <div className="space-y-2 rounded-xl border border-white/10 p-3">
          <p className="text-sm font-semibold">Quick start: click one to fill the form</p>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((t) => <button key={t.title} type="button" className="btn-ghost btn-sm" onClick={() => setPr({ ...pr, title: t.title, category: catName(t.category), variants: t.options })}>{t.title}</button>)}
          </div>
          <p className="text-xs text-zinc-500">The prices are only estimates in TND. Change them here, or later in Inventory.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Product name"><input className="input" maxLength={120} placeholder="Free Fire Diamonds" value={pr.title} onChange={(e) => setPr({ ...pr, title: e.target.value })} /></Field>
          <Field label="Category (website and Discord)">
            <select className="input" value={pr.category} onChange={(e) => setPr({ ...pr, category: e.target.value })}>
              <option value="">Choose a category</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Options, one per line: name | price in DT"><textarea className="input min-h-24 font-mono text-sm" placeholder={'110 Diamond | 4.9\n231 Diamond | 8.9'} value={pr.variants} onChange={(e) => setPr({ ...pr, variants: e.target.value })} /></Field>
        <Field label="Description (optional)"><textarea className="input min-h-16" maxLength={1500} value={pr.description} onChange={(e) => setPr({ ...pr, description: e.target.value })} /></Field>
        <ImageUpload value={pr.image_url} onChange={(v) => setPr({ ...pr, image_url: v })} folder="products" label="Picture (optional)" />
        <Field label="Put the Buy button in this channel (one you already have, optional)">{chSelect(pr.channel_id, (v) => setPr({ ...pr, channel_id: v }), true)}</Field>
        <button className="btn-primary" disabled={!!busy || !!err || !pr.title.trim() || !pr.category || !pr.variants.trim()} onClick={async () => {
          const r = await call<{ title: string; posted: boolean }>({ action: 'add_product', ...pr });
          if (!r) return;
          toast.success(r.posted ? `${r.title} is on the website and the Buy button is in the channel` : `${r.title} is on the website`);
          setPr({ title: '', category: pr.category, variants: '', description: '', image_url: '', channel_id: '' });
        }}><Spin a="add_product" />Add product</button>
        <p className="text-xs text-zinc-500">Options use manual top-up delivery. To sell instant keys, open Inventory and add the keys to the option.</p>
      </Card>

      <Card icon={<Hash className="h-4 w-4" />} title="Categories and channels">
        <p className="text-sm text-zinc-400">Make a new category or channel in your server without opening Discord.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className="input" maxLength={90} placeholder="free-fire" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
          <Field label="Put the channel inside">
            <select className="input" value={nc.parent_id} onChange={(e) => setNc({ ...nc, parent_id: e.target.value })}>
              <option value="">No category</option>{(ov?.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={nc.read_only} onChange={(e) => setNc({ ...nc, read_only: e.target.checked })} />Read-only (members can read but not type)</label>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={!!busy || !!err || !nc.name.trim()} onClick={async () => { if (await call({ action: 'create_channel', kind: 'category', name: nc.name, read_only: nc.read_only }, 'Category created')) { setNc({ ...nc, name: '' }); load(); } }}><Spin a="create_channel" />Create category</button>
          <button className="btn-primary" disabled={!!busy || !!err || !nc.name.trim()} onClick={async () => { if (await call({ action: 'create_channel', kind: 'channel', name: nc.name, parent_id: nc.parent_id, read_only: nc.read_only }, 'Channel created')) { setNc({ ...nc, name: '' }); load(); } }}><Spin a="create_channel" />Create channel</button>
        </div>
      </Card>

      <Card icon={<Megaphone className="h-4 w-4" />} title="Send an announcement">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Channel">{chSelect(an.channel_id, (v) => setAn({ ...an, channel_id: v }))}</Field>
          <Field label="Notify">
            <select className="input" value={an.ping} onChange={(e) => setAn({ ...an, ping: e.target.value })}>
              <option value="none">Nobody</option><option value="everyone">@everyone</option><option value="here">@here</option><option value="role">A role</option>
            </select>
          </Field>
          {an.ping === 'role' && <Field label="Role to notify">{roleSelect(an.role_id, (v) => setAn({ ...an, role_id: v }))}</Field>}
          <Field label="Title"><input className="input" value={an.title} maxLength={200} onChange={(e) => setAn({ ...an, title: e.target.value })} /></Field>
        </div>
        <Field label="Message"><textarea className="input min-h-28" value={an.message} maxLength={3500} onChange={(e) => setAn({ ...an, message: e.target.value })} /></Field>
        <ImageUpload value={an.image_url} onChange={(v) => setAn({ ...an, image_url: v })} folder="discord" label="Image (optional)" />
        <button className="btn-primary" disabled={!!busy} onClick={async () => { if (await call({ action: 'announce', ...an }, 'Announcement sent')) setAn({ ...an, title: '', message: '', image_url: '' }); }}><Spin a="announce" />Send announcement</button>
      </Card>

      <Card icon={<ShoppingBag className="h-4 w-4" />} title="Post products with a Buy button">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Channel">{chSelect(shop.channel_id, (v) => setShop({ ...shop, channel_id: v }))}</Field>
          <Field label="One product">
            <select className="input" value={shop.product_id} onChange={(e) => setShop({ ...shop, product_id: e.target.value })}>
              <option value="">Choose a product</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.category}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <button className="btn-primary" disabled={!!busy || !shop.product_id || !shop.channel_id} onClick={() => call({ action: 'post_product', channel_id: shop.channel_id, product_id: shop.product_id }, 'Product posted')}><Spin a="post_product" />Post this product</button>
          <div className="min-w-44">
            <span className="label">Or a whole category</span>
            <select className="input" value={shop.category} onChange={(e) => setShop({ ...shop, category: e.target.value })}>
              <option value="">All products</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <button className="btn-ghost" disabled={!!busy || !shop.channel_id} onClick={() => { if (confirm('Post every matching product in this channel?')) call({ action: 'post_shop', channel_id: shop.channel_id, category: shop.category }, 'Products posted'); }}><Spin a="post_shop" />Post all</button>
        </div>
        <p className="text-xs text-zinc-500">To update prices and stock on old posts, type <code>/refresh-listings</code> in that Discord channel.</p>
      </Card>

      <Card icon={<Hash className="h-4 w-4" />} title="Ticket system">
        <p className="text-sm text-zinc-400">Change how tickets work without restarting the bot. Save, then post or update the panel.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cfg.tickets_enabled !== false} onChange={(e) => setCfg({ ...cfg, tickets_enabled: e.target.checked })} />
          Enable ticket creation from Discord
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Max open tickets per customer"><input className="input" type="number" min={1} max={20} value={cfg.max_open_tickets ?? 3} onChange={(e) => setCfg({ ...cfg, max_open_tickets: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} /></Field>
          <Field label="Panel title"><input className="input" maxLength={200} placeholder="Dinar Pay Support" value={cfg.panel_title ?? ''} onChange={(e) => setC('panel_title', e.target.value)} /></Field>
        </div>
        <Field label="Panel text (shown above the buttons)"><textarea className="input min-h-20" maxLength={1500} value={cfg.panel_description ?? ''} onChange={(e) => setC('panel_description', e.target.value)} /></Field>
        <Field label="Welcome message inside every new ticket"><textarea className="input min-h-20" maxLength={1000} placeholder="Describe your request and a staff member will reply here." value={cfg.ticket_welcome_message ?? ''} onChange={(e) => setC('ticket_welcome_message', e.target.value)} /></Field>

        <div className="space-y-2">
          <p className="text-sm font-semibold">Ticket buttons (up to 5)</p>
          {tcats.map((c, i) => (
            <div key={c.key} className="grid items-end gap-2 rounded-xl border border-white/10 p-3 sm:grid-cols-[1.2fr_1.2fr_1fr_auto_auto]">
              <Field label="Button text (emoji allowed)"><input className="input" maxLength={80} value={c.label} onChange={(e) => editCat(i, { label: e.target.value })} /></Field>
              <Field label="Ticket subject"><input className="input" maxLength={120} value={c.subject} onChange={(e) => editCat(i, { subject: e.target.value })} /></Field>
              <Field label="Counts as">
                <select className="input" value={c.kind} onChange={(e) => editCat(i, { kind: e.target.value as TicketCat['kind'] })}>
                  <option value="order">Order support</option><option value="custom_usd">Custom USD</option><option value="general">General help</option><option value="custom_help">Custom help</option>
                </select>
              </Field>
              <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" checked={c.enabled} onChange={(e) => editCat(i, { enabled: e.target.checked })} />On</label>
              <button className="btn-ghost btn-sm mb-1 text-crimson" aria-label="Delete button" onClick={() => setCats2(tcats.filter((_, n) => n !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          {tcats.length < 5 && (
            <button className="btn-ghost btn-sm" onClick={() => setCats2([...tcats, { key: `c${Date.now().toString(36)}`, label: '🎫 New ticket', subject: 'Support request', kind: 'general', enabled: true }])}><Plus className="h-3.5 w-3.5" />Add a button</button>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-white/10 pt-3">
          <button className="btn-primary" disabled={!!busy} onClick={saveCfg}><Spin a="cfg" />Save ticket settings</button>
          <div className="min-w-56 flex-1"><Field label="Post the panel in this channel">{chSelect(panelCh, setPanelCh)}</Field></div>
          <button className="btn-ghost" disabled={!!busy || !panelCh} onClick={() => call({ action: 'post_ticket_panel', channel_id: panelCh }, 'Ticket panel posted')}><Spin a="post_ticket_panel" />Post ticket panel</button>
        </div>
        <p className="text-xs text-zinc-500">Save first, then post: the panel uses the saved text and buttons. To change an old panel, delete it under “Posts made from here” and post a new one. If you see a “column” error, run <code>010_ticket_system.sql</code> in Supabase.</p>
      </Card>

      <Card icon={<ScrollText className="h-4 w-4" />} title="Activity log">
        <p className="text-sm text-zinc-400">The bot writes a small card in this channel when tickets open or close, orders are approved or rejected, and when you change things here.</p>
        <Field label="Log channel">{chSelect(cfg.log_channel_id ?? '', (v) => setCfg({ ...cfg, log_channel_id: v }), true)}</Field>
        <div className="flex flex-wrap gap-4 text-sm">
          {(['tickets', 'orders', 'admin'] as const).map((k) => (
            <label key={k} className="flex items-center gap-1.5">
              <input type="checkbox" checked={logEv[k] !== false} onChange={(e) => setCfg({ ...cfg, log_events: { ...logEv, [k]: e.target.checked } })} />
              {k === 'tickets' ? 'Tickets' : k === 'orders' ? 'Orders and top-ups' : 'Admin panel changes'}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy} onClick={saveCfg}><Spin a="cfg" />Save</button>
          <button className="btn-ghost" disabled={!!busy || !!err || !cfg.log_channel_id} onClick={() => call({ action: 'test_log' }, 'Test message sent')}><Spin a="test_log" />Send a test message</button>
        </div>
        <p className="text-xs text-zinc-500">Press Save before sending the test. The bot needs permission to write in that channel.</p>
      </Card>

      <Card icon={<UserCog className="h-4 w-4" />} title="Self-assign role panel">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Channel">{chSelect(rp.channel_id, (v) => setRp({ ...rp, channel_id: v }))}</Field>
          <Field label="Title"><input className="input" value={rp.title} onChange={(e) => setRp({ ...rp, title: e.target.value })} /></Field>
        </div>
        <div>
          <span className="label">Roles members can pick (up to 5)</span>
          <div className="flex flex-wrap gap-2">
            {roles.filter((r) => r.safe).map((r) => {
              const on = rp.role_ids.includes(r.id);
              return <button key={r.id} type="button" onClick={() => setRp({ ...rp, role_ids: on ? rp.role_ids.filter((x) => x !== r.id) : rp.role_ids.length < 5 ? [...rp.role_ids, r.id] : rp.role_ids })}
                className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-brand bg-brand font-semibold text-snow' : 'border-line bg-surface text-zinc-300'}`}>{r.name}</button>;
            })}
            {!roles.some((r) => r.safe) && <p className="text-sm text-zinc-500">No safe roles found. Roles with admin or moderation powers are hidden on purpose.</p>}
          </div>
        </div>
        <button className="btn-primary" disabled={!!busy || !rp.channel_id || !rp.role_ids.length} onClick={() => call({ action: 'post_role_panel', ...rp }, 'Role panel posted')}><Spin a="post_role_panel" />Post role panel</button>
      </Card>

      <Card icon={<RefreshCw className="h-4 w-4" />} title="Posts made from here">
        {!posts?.length ? <p className="text-sm text-zinc-500">Nothing yet. Announcements, products and panels you post from this page show up here, so you can refresh or delete them. (Run 007_discord_posts.sql once for this list.)</p> : (
          <ul className="divide-y divide-line">
            {posts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{p.title || p.kind}</b>
                  <span className="text-xs text-zinc-500">{p.kind.replace('_', ' ')} · #{channels.find((c) => c.id === p.channel_id)?.name ?? 'channel'} · {new Date(p.created_at).toLocaleString()}</span>
                </span>
                {p.kind === 'product' && <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => call({ action: 'refresh_post', post_id: p.id }, 'Prices and stock updated')}><RefreshCw className="h-3.5 w-3.5" />Refresh</button>}
                <button className="btn-ghost btn-sm text-crimson" disabled={!!busy} onClick={() => { if (confirm('Delete this message in Discord?')) call({ action: 'delete_post', post_id: p.id }, 'Deleted'); }}><Trash2 className="h-3.5 w-3.5" />Delete</button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card icon={<Users className="h-4 w-4" />} title="Welcome messages and automatic roles">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Welcome channel">{chSelect(cfg.welcome_channel_id ?? '', (v) => setC('welcome_channel_id', v), true)}</Field>
          <Field label="Role for every new member">{roleSelect(cfg.auto_role_id, (v) => setC('auto_role_id', v), true)}</Field>
          <Field label="Customer role (after linking on the website)">{roleSelect(cfg.customer_role_id, (v) => setC('customer_role_id', v), true)}</Field>
          <span />
          <Field label="VIP Iron role">{roleSelect(cfg.vip_role_iron, (v) => setC('vip_role_iron', v), true)}</Field>
          <Field label="VIP Gold role">{roleSelect(cfg.vip_role_gold, (v) => setC('vip_role_gold', v), true)}</Field>
          <Field label="VIP Ascendant role">{roleSelect(cfg.vip_role_ascendant, (v) => setC('vip_role_ascendant', v), true)}</Field>
          <Field label="VIP Radiant role">{roleSelect(cfg.vip_role_radiant, (v) => setC('vip_role_radiant', v), true)}</Field>
        </div>
        <Field label="Welcome text (use {user} and {server}; empty = default text)">
          <textarea className="input min-h-24" value={cfg.welcome_message ?? ''} onChange={(e) => setC('welcome_message', e.target.value)} placeholder="Welcome {user} to {server}! Read the rules and open a ticket if you need help." />
        </Field>
        <button className="btn-primary" disabled={!!busy} onClick={saveCfg}><Spin a="cfg" />Save settings</button>
        <p className="text-xs text-zinc-500">The bot role must be above these roles in Server Settings → Roles. Roles with admin or moderation powers are hidden.</p>
      </Card>

      <Card icon={<ShieldAlert className="h-4 w-4" />} title="Moderation">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Action">
            <select className="input" value={mod.type} onChange={(e) => setMod({ ...mod, type: e.target.value })}>
              <option value="timeout">Mute (timeout)</option><option value="kick">Kick</option><option value="ban">Ban</option><option value="unban">Unban</option>
            </select>
          </Field>
          <Field label="Discord user ID (numbers, from Developer Mode → Copy ID)"><input className="input" inputMode="numeric" value={mod.user_id} onChange={(e) => setMod({ ...mod, user_id: e.target.value.trim() })} /></Field>
          {mod.type === 'timeout' && <Field label="Minutes (0 removes the mute)"><input type="number" min={0} max={40320} className="input" value={mod.minutes} onChange={(e) => setMod({ ...mod, minutes: Number(e.target.value) })} /></Field>}
          <Field label="Reason (saved in the audit log)"><input className="input" value={mod.reason} maxLength={300} onChange={(e) => setMod({ ...mod, reason: e.target.value })} /></Field>
        </div>
        <button className="btn-primary" disabled={!!busy || !mod.user_id} onClick={() => { if (confirm(`${mod.type} this user?`)) call({ action: 'moderate', ...mod }, 'Done'); }}><Spin a="moderate" />Apply</button>
      </Card>
    </div>
  );
}

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <section className="card space-y-3 p-4"><h2 className="flex items-center gap-2 font-display font-bold">{icon}{title}</h2>{children}</section>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="label">{label}</span>{children}</div>;
}
