'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/** Friendly fallback when a page crashes, with the actual message so it can be fixed. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <h1 className="font-display text-2xl font-extrabold text-white">This page hit a problem</h1>
      <p className="mt-2 text-sm text-zinc-400">Try again. If it keeps happening, open the status page to see what is missing.</p>
      <pre className="mt-4 max-w-full overflow-x-auto rounded-xl border border-line bg-surface p-3 text-left text-xs text-crimson">{error.message}</pre>
      <div className="mt-5 flex gap-2">
        <button className="btn-primary" onClick={reset}>Try again</button>
        <Link href="/status" className="btn-ghost">Check status</Link>
      </div>
    </div>
  );
}
