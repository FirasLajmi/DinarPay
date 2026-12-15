// Shared helpers for all Dinar Pay Edge Functions (Deno runtime).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export const env = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing environment variable: ${name}`);
  return v;
};

/**
 * A Discord setting chosen in Admin → Discord (table discord_config) wins; the Edge Function secret is the fallback.
 * Cached for 15 seconds per function instance.
 */
let settingsCache: { at: number; row: Record<string, any> } | null = null;
// deno-lint-ignore no-explicit-any
export async function configRow(): Promise<Record<string, any>> {
  if (!settingsCache || Date.now() - settingsCache.at > 15_000) {
    const { data } = await db().from('discord_config').select('*').eq('id', 1).maybeSingle();
    // deno-lint-ignore no-explicit-any
    settingsCache = { at: Date.now(), row: (data as Record<string, any>) ?? {} };
  }
  return settingsCache.row;
}
export function forgetConfigCache() { settingsCache = null; }

export async function setting(column: string, envName: string, required = true): Promise<string> {
  const v = (await configRow())[column] || Deno.env.get(envName) || '';
  if (!v && required) throw new Error(`Missing setting: choose it in Admin → Discord (or set ${envName})`);
  return String(v);
}

/** Service-role client. Never expose this to the browser. */
export const db = () =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

/** Constant-time comparison to avoid leaking the secret through timing. */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Validates `Authorization: Bearer <INTERNAL_WEBHOOK_SECRET>`. */
export function isInternal(req: Request): boolean {
  const secret = Deno.env.get('INTERNAL_WEBHOOK_SECRET');
  if (!secret || secret.length < 16) return false;
  const header = req.headers.get('Authorization') ?? '';
  if (!header.startsWith('Bearer ')) return false;
  return safeEqual(header.slice(7), secret);
}

/** Resolve a `storage://bucket/path` reference into a short-lived signed URL. */
export async function signStorageUrl(
  sb: ReturnType<typeof db>,
  ref: string | null | undefined,
  expiresIn = 3600,
): Promise<string | null> {
  if (!ref || !ref.startsWith('storage://')) return ref ?? null;
  const [bucket, ...rest] = ref.slice('storage://'.length).split('/');
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(rest.join('/'), expiresIn);
  if (error) return null;
  return data.signedUrl;
}

export const tnd = (n: number | string) => `${Number(n).toFixed(2)} TND`;
