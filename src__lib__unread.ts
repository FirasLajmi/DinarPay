'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { supabaseBrowser } from '@/lib/supabase/client';

/** Live unread-ticket count shared by the bottom nav, the navbar and the floating chat widget. */
export function useUnreadTotal() {
  const { user } = useAuth();
  const [total, setTotal] = useState(0);
  const load = useCallback(async () => {
    if (!user) return setTotal(0);
    const { data } = await supabaseBrowser().rpc('ticket_unread');
    setTotal(((data as { unread: number }[]) ?? []).reduce((n, r) => n + r.unread, 0));
  }, [user]);
  useEffect(() => {
    load();
    if (!user) return;
    const sb = supabaseBrowser();
    const ch = sb.channel(`unread-total-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_messages' }, load)
      .subscribe();
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      sb.removeChannel(ch);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, load]);
  return { total, reload: load };
}
