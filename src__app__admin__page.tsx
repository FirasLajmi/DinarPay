'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { cn, fmtNum, fmtTND } from '@/lib/utils';

interface Stats {
  days: number;
  kpi: {
    revenue_tnd: number; profit_tnd: number; orders_completed: number; orders_created: number; avg_order_tnd: number;
    verifying: number; processing: number; pending_topups: number; open_tickets: number; new_users: number;
    wallet_liability_tnd: number; sla_minutes: number | null;
  };
  series: { day: string; revenue: number; profit: number; orders: number }[];
}

// Validated categorical pair on the dark surface (scripts/validate_palette.js --mode dark): blue + amber, light surface
const REVENUE = '#2B4C9B';
const PROFIT = '#B7791F';

function Kpi({ label, value, sub, href, tone }: { label: string; value: string; sub?: string; href?: string; tone?: 'warn' }) {
  const body = (
    <div className={cn('card h-full p-4', tone === 'warn' && 'border-amber-500/40')}>
      <p className="label">{label}</p>
      <p className="font-display text-2xl font-extrabold">{value}</p>
      {sub && <p className="mt-1 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
  return href ? <Link href={href} className="block transition hover:opacity-90">{body}</Link> : body;
}

export default function AdminOverview() {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<Stats['series'][number] | null>(null);

  useEffect(() => {
    setStats(null);
    supabaseBrowser().rpc('admin_dashboard_stats', { p_days: days }).then(({ data }) => setStats(data as Stats));
  }, [days]);

  const k = stats?.kpi;
  const conversion = k && k.orders_created > 0 ? (k.orders_completed / k.orders_created) * 100 : 0;
  const margin = k && k.revenue_tnd > 0 ? (k.profit_tnd / k.revenue_tnd) * 100 : 0;
  const last = hover ?? stats?.series[stats.series.length - 1];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h1">Overview</h1>
        <div className="inline-flex rounded-lg border border-line bg-surface p-1 text-sm" role="group" aria-label="Date range">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} className={cn('rounded-md px-3 py-1', days === d ? 'bg-brand text-canvas' : 'text-zinc-400')}>{d}d</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!k ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />) : (
          <>
            <Kpi label="Revenue" value={fmtTND(k.revenue_tnd)} sub={`${k.orders_completed} completed orders`} />
            <Kpi label="Net profit" value={fmtTND(k.profit_tnd)} sub={`${margin.toFixed(1)}% margin`} />
            <Kpi label="Conversion" value={`${conversion.toFixed(1)}%`} sub={`${k.orders_completed} of ${k.orders_created} orders`} />
            <Kpi label="Avg. first reply (SLA)" value={k.sla_minutes != null ? `${k.sla_minutes} min` : '—'} sub="Ticket first staff response" />
            <Kpi label="To verify" value={String(k.verifying)} sub="Payments waiting" href="/admin/orders?status=verifying" tone={k.verifying > 0 ? 'warn' : undefined} />
            <Kpi label="Top-ups pending" value={String(k.pending_topups)} sub="Wallet top-ups" href="/admin/orders?tab=topups" tone={k.pending_topups > 0 ? 'warn' : undefined} />
            <Kpi label="Open tickets" value={String(k.open_tickets)} sub={`${k.processing} orders processing`} href="/admin/tickets" />
            <Kpi label="Wallet liability" value={fmtTND(k.wallet_liability_tnd)} sub={`${k.new_users} new users`} />
          </>
        )}
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold">Net profit vs revenue (TND)</h2>
            <p className="text-xs text-zinc-500">Completed orders per day · Africa/Tunis</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: REVENUE }} />Revenue {last ? <b className="text-zinc-100">{fmtNum(last.revenue)}</b> : null}</span>
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: PROFIT }} />Net profit {last ? <b className="text-zinc-100">{fmtNum(last.profit)}</b> : null}</span>
            <button className="btn-ghost btn-sm" onClick={() => setTable((t) => !t)}>{table ? 'Chart' : 'Table'}</button>
          </div>
        </div>

        <div className="mt-4 h-64 md:h-72">
          {!stats ? <Skeleton className="h-full" /> : table ? (
            <div className="h-full overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs text-zinc-400"><tr><th className="py-1.5">Day</th><th>Orders</th><th>Revenue</th><th>Profit</th></tr></thead>
                <tbody>{[...stats.series].reverse().map((r) => <tr key={r.day} className="border-t border-line"><td className="py-1.5">{r.day}</td><td>{r.orders}</td><td>{fmtNum(r.revenue)}</td><td>{fmtNum(r.profit)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                onMouseMove={(s) => setHover((s?.activePayload?.[0]?.payload as Stats['series'][number]) ?? null)} onMouseLeave={() => setHover(null)}>
                <CartesianGrid stroke="#E4E2DF" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tickFormatter={(d: string) => d.slice(5)} stroke="#9ca3af" tick={{ fill: '#52525b', fontSize: 11 }} tickLine={false} minTickGap={24} />
                <YAxis stroke="#9ca3af" tick={{ fill: '#52525b', fontSize: 11 }} tickLine={false} axisLine={false} width={48} />
                <Tooltip cursor={{ stroke: '#9ca3af' }} contentStyle={{ background: '#FFFFFF', border: '1px solid #E4E2DF', color: '#0F1B3D', borderRadius: 8, fontSize: 12 }}
                  formatter={(v: number, n: string) => [fmtTND(v), n === 'revenue' ? 'Revenue' : 'Net profit']} labelFormatter={(l: string) => l} />
                <Line type="monotone" dataKey="revenue" stroke={REVENUE} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#FFFFFF', strokeWidth: 2 }} />
                <Line type="monotone" dataKey="profit" stroke={PROFIT} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#FFFFFF', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
