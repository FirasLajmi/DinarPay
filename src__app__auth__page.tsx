'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Headset, Loader2, ShieldCheck, X, Zap } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useCatalog } from '@/lib/catalog';
import { supabaseBrowser } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

function AuthForm() {
  const sb = supabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/dashboard';
  const [mode, setMode] = useState<'signin' | 'signup'>(params.get('mode') === 'signup' || params.get('ref') ? 'signup' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [referral, setReferral] = useState(params.get('ref') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const catalog = useCatalog();
  const variantCount = (catalog ?? []).reduce((n, p) => n + p.product_variants.length, 0);

  useEffect(() => {
    if (!referral) {
      const saved = localStorage.getItem('dinarpay.ref');
      if (saved) setReferral(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      } else {
        if (username.trim().length < 3) throw new Error('Choose a username with at least 3 characters.');
        const { data, error } = await sb.auth.signUp({
          email, password,
          options: {
            data: { username: username.trim(), referral_code: referral.trim() || undefined },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });
        if (error) throw error;
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else {
          setNotice('Check your inbox to confirm your email, then sign in.');
          setMode('signin');
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function discord() {
    setError(null);
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'discord',
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`, scopes: 'identify email' },
    });
    if (error) setError(error.message);
  }

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <Logo />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white">{mode === 'signin' ? 'Log in' : 'Create account'}</h1>
          <p className="mt-1 text-sm text-gray-400">{mode === 'signin' ? 'Access your orders, keys and balance.' : 'Join to pay in dinars and get keys instantly.'}</p>
          <div className="mt-6">
        <div className="mb-5 grid grid-cols-2 rounded-xl border border-white/10 bg-pill p-1 text-sm">
          {(['signin', 'signup'] as const).map((m) => (
            <button key={m} onClick={() => { setMode(m); setError(null); }}
              className={cn('rounded-lg py-2 font-semibold', mode === m ? 'bg-brand text-canvas' : 'text-zinc-400 hover:text-zinc-100')}>
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>

        <button onClick={discord} className="btn w-full bg-blurple py-3 text-snow hover:bg-[#4752C4]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.2.5a18 18 0 0 0-4.4 0L10.6 3a19.8 19.8 0 0 0-4.9 1.4C2.6 9 1.8 13.5 2.2 18a20 20 0 0 0 6 3l.7-1.1c-.4-.1-.8-.3-1.2-.5l.3-.2a14 14 0 0 0 11.9 0l.3.2c-.4.2-.8.4-1.2.5l.7 1.1a20 20 0 0 0 6-3c.5-5.2-.8-9.7-3.4-13.6ZM9.1 15.3c-1.2 0-2.1-1.1-2.1-2.400s.9-2.400 2.100-2.400 2.100 1.100 2.100 2.400-.9 2.400-2.100 2.400Zm5.800 0c-1.200 0-2.100-1.100-2.100-2.400s.9-2.400 2.100-2.400 2.100 1.100 2.100 2.400-.9 2.400-2.100 2.400Z" /></svg>
          Continue with Discord
        </button>
        <div className="my-4 flex items-center gap-3 text-xs text-zinc-500"><span className="h-px flex-1 bg-white/10" />OR<span className="h-px flex-1 bg-white/10" /></div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="label" htmlFor="u">Username</label>
              <input id="u" className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={40} required autoComplete="nickname" />
            </div>
          )}
          <div>
            <label className="label" htmlFor="e">Email</label>
            <input id="e" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </div>
          <div>
            <label className="label" htmlFor="p">Password</label>
            <input id="p" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
          </div>
          {mode === 'signup' && (
            <div>
              <label className="label" htmlFor="r">Referral / creator code (optional)</label>
              <input id="r" className="input uppercase" value={referral} onChange={(e) => setReferral(e.target.value)} maxLength={24} />
            </div>
          )}
          {error && <p role="alert" className="rounded-lg border border-crimson/30 bg-crimson/10 px-3 py-2 text-sm text-crimson">{error}</p>}
          {notice && <p className="rounded-lg border border-emerald/30 bg-emerald/10 px-3 py-2 text-sm text-emerald">{notice}</p>}
          <button className="w-full rounded-xl bg-brand py-3.5 text-base font-bold text-snow shadow-lg shadow-brand/20 transition hover:bg-brand-hover disabled:opacity-60" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>
          </div>
        </div>
        <p className="text-center text-xs text-gray-500 lg:text-left">© {new Date().getFullYear()} Dinar Pay</p>
      </div>

      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#3B66D6] via-[#2B4C9B] to-[#1B3374] lg:block">
        <div className="pointer-events-none absolute -right-24 -top-20 h-96 w-96 rounded-full bg-snow/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-80 w-80 rounded-full bg-snow/10 blur-2xl" />
        <Link href="/" aria-label="Back to store" className="absolute right-6 top-6 flex h-11 w-11 items-center justify-center rounded-full bg-snow/15 text-snow backdrop-blur transition hover:bg-snow/25"><X className="h-5 w-5" /></Link>
        <div className="relative flex h-full flex-col justify-between p-12">
          <div>
            {variantCount > 0 && <span className="inline-flex items-center gap-2 rounded-full bg-snow px-4 py-1.5 text-xs font-bold text-brand"><span className="h-1.5 w-1.5 rounded-full bg-brand" />{variantCount} digital products</span>}
            <h2 className="mt-6 max-w-lg font-display text-5xl font-extrabold leading-[1.05] tracking-tight text-snow">Games, gift cards and AI tools, paid in dinars.</h2>
            <p className="mt-4 max-w-md text-base text-snow/80">Pay with D17, Flouci, Sobflous, bank transfer or your site wallet. Every payment is checked by our team before delivery.</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: Zap, text: 'Instant keys' },
              { icon: ShieldCheck, text: 'D17, Flouci & bank' },
              { icon: Headset, text: '24/7 Discord support' },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex flex-col items-center gap-2 rounded-2xl border border-snow/20 bg-snow/10 px-3 py-5 text-center text-sm font-semibold text-snow backdrop-blur">
                <Icon className="h-5 w-5" />{text}
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

export default function AuthPage() {
  return <Suspense><AuthForm /></Suspense>;
}
