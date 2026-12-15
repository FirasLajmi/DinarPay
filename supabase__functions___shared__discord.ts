// Minimal Discord REST client used by the Edge Functions.
import { configRow, env } from './common.ts';

const API = 'https://discord.com/api/v10';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Permission bits
const P = {
  VIEW: 1n << 10n,
  SEND: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED: 1n << 14n,
  ATTACH: 1n << 15n,
  HISTORY: 1n << 16n,
  MANAGE_CHANNELS: 1n << 4n,
};
const bits = (...p: bigint[]) => p.reduce((a, b) => a | b, 0n).toString();

export const PERMS = {
  VIEW_ONLY_DENY: bits(P.VIEW),
  USER: bits(P.VIEW, P.SEND, P.ATTACH, P.HISTORY, P.EMBED),
  STAFF: bits(P.VIEW, P.SEND, P.ATTACH, P.HISTORY, P.EMBED, P.MANAGE_MESSAGES),
  BOT: bits(P.VIEW, P.SEND, P.ATTACH, P.HISTORY, P.EMBED, P.MANAGE_MESSAGES, P.MANAGE_CHANNELS),
};

// deno-lint-ignore no-explicit-any
export async function discord<T = any>(method: string, path: string, body?: unknown, attempt = 0): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bot ${env('DISCORD_BOT_TOKEN')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 429 && attempt < 3) {
    const info = await res.json().catch(() => ({ retry_after: 1 }));
    await sleep(Math.ceil((info.retry_after ?? 1) * 1000));
    return discord<T>(method, path, body, attempt + 1);
  }
  if (!res.ok) throw new Error(`Discord ${method} ${path} -> ${res.status} ${await res.text()}`);
  if (res.status === 204) return null as T;
  return (await res.json()) as T;
}

export const postMessage = (channelId: string, payload: unknown) =>
  discord('POST', `/channels/${channelId}/messages`, payload);

export const slug = (s: string) =>
  (s || 'user').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'user';

export const COLORS = { brand: 0x3b66d6, emerald: 0x10b981, crimson: 0xf43f5e, cyan: 0x06b6d4, grey: 0x71717a };


/**
 * Posts a small activity card in the log channel chosen in Admin → Discord.
 * kind: 'tickets' | 'orders' | 'admin' (each can be switched off). Never throws.
 */
export async function logEvent(
  kind: 'tickets' | 'orders' | 'admin',
  card: { title: string; color?: number; fields?: { name: string; value: string; inline?: boolean }[]; description?: string; panelPath?: string },
): Promise<void> {
  try {
    const row = await configRow();
    const channel = row.log_channel_id || Deno.env.get('LOG_CHANNEL_ID');
    if (!channel || (row.log_events && row.log_events[kind] === false)) return;
    const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');
    const body = {
      embeds: [{
        title: card.title, color: card.color ?? COLORS.brand, description: card.description,
        fields: (card.fields ?? []).map((f) => ({ ...f, value: String(f.value || '—').slice(0, 1000) })),
        footer: { text: 'Dinar Pay' }, timestamp: new Date().toISOString(),
      }],
    };
    if (site.startsWith('https://')) {
      try {
        await postMessage(channel, { ...body, components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Open Panel', url: `${site}${card.panelPath ?? '/admin'}` }] }] });
        return;
      } catch { /* retry below without the link button */ }
    }
    await postMessage(channel, body);
  } catch (e) {
    console.error('logEvent failed', (e as Error).message);
  }
}
