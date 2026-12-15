'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { Profile } from '@/lib/types';

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(
    async (uid: string | undefined) => {
      if (!uid) return setProfile(null);
      const { data } = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
      setProfile((data as Profile) ?? null);
    },
    [sb],
  );

  useEffect(() => {
    let active = true;
    sb.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      setUser(data.user);
      await loadProfile(data.user?.id);
      setLoading(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      loadProfile(session?.user?.id);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [sb, loadProfile]);

  // Live wallet / VIP / Discord-link updates
  useEffect(() => {
    if (!user) return;
    const ch = sb
      .channel(`profile-${user.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
        (p) => setProfile((prev) => ({ ...(prev as Profile), ...(p.new as Profile) })))
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [sb, user]);

  const value: AuthState = {
    user,
    profile,
    loading,
    isStaff: profile?.role === 'staff' || profile?.role === 'admin',
    isAdmin: profile?.role === 'admin',
    refreshProfile: () => loadProfile(user?.id),
    signOut: async () => {
      await sb.auth.signOut();
      window.location.href = '/';
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
