'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Link2, Unlink } from 'lucide-react';
import { Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { friendlyError } from '@/lib/utils';

const ERRORS: Record<string, string> = {
  denied: 'You cancelled the Discord authorization.',
  state: 'The security check failed. Please try again.',
  not_configured: 'Discord linking is not configured on this server yet.',
  discord_already_linked: 'That Discord account is already linked to another Dinar Pay account.',
  link_failed: 'Linking failed. Please try again.',
};

function Connections() {
  const { profile, refreshProfile } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [claimed, setClaimed] = useState<number | null>(null);

  useEffect(() => {
    if (params.get('linked')) {
      setClaimed(Number(params.get('claimed') ?? 0));
      toast.success('Discord account linked!');
      refreshProfile();
      router.replace('/dashboard/connections');
    }
    const err = params.get('error');
    if (err) {
      toast.error(ERRORS[err] ?? 'Could not link Discord.');
      router.replace('/dashboard/connections');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function unlink() {
    if (!confirm('Unlink your Discord account? Future Discord tickets will not appear in your dashboard.')) return;
    const { error } = await supabaseBrowser().rpc('unlink_discord');
    if (error) return toast.error(friendlyError(error));
    toast.success('Discord unlinked');
    refreshProfile();
  }

  if (!profile) return <Skeleton className="h-48" />;
  return (
    <div className="space-y-5">
      <h1 className="h1">Connections</h1>
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {profile.discord_id && profile.discord_avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.discord_avatar} alt="" className="h-12 w-12 rounded-full border border-discord/50" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#5865F2]/20 text-[#8c97ff]"><Link2 className="h-5 w-5" /></span>
            )}
            <div>
              <p className="font-semibold">Discord</p>
              {profile.discord_id ? (
                <p className="flex items-center gap-1.5 text-sm text-discord"><CheckCircle2 className="h-4 w-4" />Linked as {profile.discord_username}</p>
              ) : <p className="text-sm text-zinc-400">Not linked</p>}
            </div>
          </div>
          {profile.discord_id ? (
            <button className="btn-ghost" onClick={unlink}><Unlink className="h-4 w-4" />Unlink</button>
          ) : (
            <a href="/api/discord/link" className="btn w-full bg-[#5865F2] text-snow hover:bg-[#4752C4] sm:w-auto"><Link2 className="h-4 w-4" />Link Discord Account</a>
          )}
        </div>
        {claimed !== null && (
          <p className="mt-4 rounded-lg border border-discord/30 bg-discord/10 px-3 py-2 text-sm text-discord">
            {claimed > 0 ? `We found ${claimed} ticket${claimed > 1 ? 's' : ''} you opened in Discord and added ${claimed > 1 ? 'them' : 'it'} to your dashboard.` : 'No earlier Discord tickets were found. New ones will sync automatically.'}
          </p>
        )}
        <ul className="mt-5 space-y-1.5 text-sm text-zinc-400">
          <li>• Tickets you open in Discord appear here with live two-way chat.</li>
          <li>• Use <code className="rounded bg-hover px-1">/balance</code> in Discord to check your wallet and VIP tier.</li>
          <li>• Earlier Discord tickets are claimed automatically when you link.</li>
        </ul>
      </div>
    </div>
  );
}

export default function ConnectionsPage() {
  return <Suspense><Connections /></Suspense>;
}
