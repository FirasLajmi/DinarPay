'use client';

import { useEffect, useState } from 'react';
import { Empty, Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';

interface Log { id: string; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; metadata: Record<string, unknown>; created_at: string }

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [actors, setActors] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const { data } = await sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200);
      const rows = (data as Log[]) ?? [];
      setLogs(rows);
      const ids = Array.from(new Set(rows.map((r) => r.actor_id).filter(Boolean))) as string[];
      if (ids.length) {
        const { data: ps } = await sb.from('profiles').select('id, email, username').in('id', ids);
        const map: Record<string, string> = {};
        ((ps as { id: string; email: string | null; username: string | null }[]) ?? []).forEach((p) => { map[p.id] = p.username || p.email || p.id.slice(0, 8); });
        setActors(map);
      }
    })();
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Audit log</h1>
        <p className="mt-1 text-sm text-zinc-400">Every sensitive action: deliveries, refunds, key reveals, role changes. Entries cannot be edited or deleted.</p>
      </div>
      {logs === null && <Skeleton className="h-48" />}
      {logs?.length === 0 && <Empty title="Nothing logged yet" />}
      <div className="space-y-2">
        {logs?.map((l) => (
          <div key={l.id} className="rounded-2xl border border-white/[0.07] bg-surface p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-white">{l.action} <span className="font-normal text-zinc-500">· {l.entity_type}{l.entity_id ? ` ${l.entity_id.slice(0, 8)}` : ''}</span></p>
              <p className="text-xs text-zinc-500">{fmtDateTime(l.created_at)}</p>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">by {l.actor_id ? actors[l.actor_id] ?? l.actor_id.slice(0, 8) : 'system'}</p>
            {Object.keys(l.metadata ?? {}).length > 0 && <pre className="mt-2 overflow-x-auto rounded-lg bg-canvas p-2 font-mono text-[11px] text-zinc-400">{JSON.stringify(l.metadata)}</pre>}
          </div>
        ))}
      </div>
    </div>
  );
}
