'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';

interface Check { name: string; ok: boolean | null; detail: string; fix?: string }

/** Self-check for the setup: environment, database scripts, storage and login. Shows no secrets. */
export default function StatusPage() {
  const { user, profile, loading } = useAuth();
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    (async () => {
      const out: Check[] = [];
      const push = (c: Check) => { out.push(c); setChecks([...out]); };
      const hasEnv = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
      push({ name: 'Supabase keys in .env.local', ok: hasEnv, detail: hasEnv ? 'URL and public key found' : 'Missing', fix: 'Copy .env.example to .env.local, fill in the URL and key, then restart npm run dev.' });
      if (!hasEnv) return setRunning(false);
      const sb = supabaseBrowser();

      const info = await sb.rpc('public_store_info');
      push({ name: 'Database script 001 (schema)', ok: !info.error, detail: info.error ? info.error.message : 'Store settings found', fix: 'Run supabase/migrations/001_init.sql in the Supabase SQL editor.' });

      const hero = await sb.from('hero_slides').select('id', { count: 'exact', head: true });
      push({ name: 'Database script 002 (storefront)', ok: !hero.error, detail: hero.error ? hero.error.message : `${hero.count ?? 0} hero slides`, fix: 'Run supabase/migrations/002_storefront_ui.sql once.' });

      const prods = await sb.from('products').select('id', { count: 'exact', head: true }).eq('is_active', true);
      push({ name: 'Products', ok: !prods.error && (prods.count ?? 0) > 0, detail: prods.error ? prods.error.message : `${prods.count ?? 0} active products`, fix: 'Add products in Admin → Inventory (or run 001/002 to get the sample ones).' });

      const rev = await sb.rpc('public_reviews', { p_product_id: null, p_limit: 1, p_featured_first: true });
      push({ name: 'Reviews function', ok: !rev.error, detail: rev.error ? rev.error.message : 'Working', fix: 'Run 002_storefront_ui.sql.' });

      const bucket = await sb.storage.from('storefront-media').list('', { limit: 1 });
      push({ name: 'Image storage (script 003)', ok: !bucket.error, detail: bucket.error ? bucket.error.message : 'Bucket storefront-media found', fix: 'Run supabase/migrations/003_storefront_media.sql to enable image uploads.' });

      setRunning(false);
    })();
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">Setup status</h1>
      <p className="mt-1 text-sm text-zinc-400">Green means working. For red items, follow the fix line.</p>
      <div className="mt-6 space-y-3">
        {checks.map((c) => (
          <div key={c.name} className="rounded-2xl border border-line bg-surface p-4">
            <p className="flex items-center gap-2 font-semibold text-white">
              {c.ok ? <CheckCircle2 className="h-5 w-5 text-emerald" /> : <XCircle className="h-5 w-5 text-crimson" />}{c.name}
            </p>
            <p className="mt-1 break-words text-sm text-zinc-400">{c.detail}</p>
            {!c.ok && c.fix && <p className="mt-2 rounded-lg bg-canvas p-2 text-sm text-zinc-300">Fix: {c.fix}</p>}
          </div>
        ))}
        {running && <p className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Checking…</p>}
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="flex items-center gap-2 font-semibold text-white">
            {loading ? <Loader2 className="h-5 w-5 animate-spin text-zinc-500" /> : user ? <CheckCircle2 className="h-5 w-5 text-emerald" /> : <XCircle className="h-5 w-5 text-zinc-500" />}Login
          </p>
          <p className="mt-1 text-sm text-zinc-400">{loading ? 'Checking…' : user ? `Signed in as ${profile?.email ?? user.email} (${profile?.role ?? 'no profile row'})` : 'Not signed in. This is fine for browsing.'}</p>
          {!loading && user && !profile && <p className="mt-2 rounded-lg bg-canvas p-2 text-sm text-zinc-300">Fix: your account has no profile row. Run 001_init.sql, then sign up again with a new email.</p>}
        </div>
      </div>
      <Link href="/" className="btn-ghost mt-6">Back to the store</Link>
    </div>
  );
}
