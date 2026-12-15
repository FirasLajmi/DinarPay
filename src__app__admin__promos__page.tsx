'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Pencil, Trash2 } from 'lucide-react';
import { Modal, Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { cn, friendlyError } from '@/lib/utils';
import type { PromoCode } from '@/lib/types';

type Row = PromoCode & { affiliate: { username: string | null; email: string | null } | null };

export default function PromosPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [form, setForm] = useState({ code: '', discount: '10', creatorEmail: '', commission: '10', maxUses: '' });
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ id: string; code: string; discount: string; commission: string; maxUses: string; hasCreator: boolean } | null>(null);

  async function saveEdit() {
    if (!edit) return;
    const d = Number(edit.discount), c = Number(edit.commission);
    if (!(d >= 0 && d <= 90)) return toast.error('Discount must be between 0 and 90');
    if (edit.hasCreator && !(c >= 0 && c <= 100)) return toast.error('Commission must be between 0 and 100');
    setBusy(true);
    const { error } = await sb.from('promo_codes').update({
      discount_percent: d, affiliate_commission_percent: edit.hasCreator ? c : 0, max_uses: edit.maxUses ? Number(edit.maxUses) : null,
    }).eq('id', edit.id);
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    toast.success('Code updated');
    setEdit(null);
    load();
  }

  const load = useCallback(async () => {
    const { data } = await sb.from('promo_codes').select('*, affiliate:profiles!promo_codes_affiliate_user_id_fkey(username, email)').order('code');
    setRows((data as unknown as Row[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  async function create() {
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return toast.error('Code: 3–24 letters, numbers, - or _.');
    setBusy(true);
    try {
      let affiliate: string | null = null;
      if (form.creatorEmail.trim()) {
        const { data } = await sb.from('profiles').select('id').ilike('email', form.creatorEmail.trim()).maybeSingle();
        if (!data) throw new Error('USER_NOT_FOUND');
        affiliate = data.id;
      }
      const { error } = await sb.from('promo_codes').insert({
        code, discount_percent: Number(form.discount), affiliate_user_id: affiliate,
        affiliate_commission_percent: affiliate ? Number(form.commission) : 0, max_uses: form.maxUses ? Number(form.maxUses) : null,
      });
      if (error) throw error;
      toast.success(`Code ${code} created`);
      setForm({ code: '', discount: '10', creatorEmail: '', commission: '10', maxUses: '' });
      load();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(r: Row) {
    const { error } = await sb.from('promo_codes').update({ is_active: !r.is_active }).eq('id', r.id);
    if (error) return toast.error(friendlyError(error));
    load();
  }
  async function remove(r: Row) {
    if (!confirm(`Delete code ${r.code}? Past orders keep their discount.`)) return;
    const { error } = await sb.from('promo_codes').delete().eq('id', r.id);
    if (error) return toast.error('Cannot delete a code already used on orders — deactivate it instead.');
    load();
  }

  return (
    <div className="space-y-5">
      <h1 className="h1">Promo codes &amp; creators</h1>
      <div className="card space-y-4 p-4">
        <h2 className="font-display font-bold">New code</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div><span className="label">Code</span><input className="input uppercase" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="STREAMER10" /></div>
          <div><span className="label">Buyer discount %</span><input type="number" min={0} max={90} className="input" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></div>
          <div><span className="label">Creator email (optional)</span><input type="email" className="input" value={form.creatorEmail} onChange={(e) => setForm({ ...form, creatorEmail: e.target.value })} placeholder="streamer@mail.com" /></div>
          <div><span className="label">Commission % of profit</span><input type="number" min={0} max={100} className="input" disabled={!form.creatorEmail} value={form.commission} onChange={(e) => setForm({ ...form, commission: e.target.value })} /></div>
          <div><span className="label">Max uses</span><input type="number" min={1} className="input" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} placeholder="∞" /></div>
        </div>
        <button className="btn-primary" onClick={create} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create code</button>
        <p className="text-xs text-zinc-500">Creator codes pay the linked user a share of the order&apos;s net profit into their TND wallet when the order completes. Regular users&apos; personal referral codes use the defaults from Settings.</p>
      </div>

      <div className="card overflow-x-auto">
        {rows === null ? <Skeleton className="m-4 h-24" /> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500"><tr><th className="p-3">Code</th><th>Discount</th><th>Creator</th><th>Commission</th><th>Used</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-zinc-500">No codes yet</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} className={cn('border-t border-line', !r.is_active && 'opacity-50')}>
                  <td className="p-3 font-mono font-semibold">{r.code}</td>
                  <td>{r.discount_percent}%</td>
                  <td>{r.affiliate ? `${r.affiliate.username} (${r.affiliate.email})` : '—'}</td>
                  <td>{r.affiliate ? `${r.affiliate_commission_percent}%` : '—'}</td>
                  <td>{r.used_count}{r.max_uses ? ` / ${r.max_uses}` : ''}</td>
                  <td className="space-x-2 pr-3 text-right">
                    <button className="btn-ghost btn-sm" onClick={() => setEdit({ id: r.id, code: r.code, discount: String(r.discount_percent), commission: String(r.affiliate_commission_percent), maxUses: r.max_uses ? String(r.max_uses) : '', hasCreator: !!r.affiliate_user_id })}><Pencil className="h-3.5 w-3.5" />Edit</button>
                    <button className="btn-ghost btn-sm" onClick={() => toggle(r)}>{r.is_active ? 'Disable' : 'Enable'}</button>
                    <button className="btn-danger btn-sm" onClick={() => remove(r)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit ${edit.code}` : 'Edit code'}>
        {edit && (
          <div className="space-y-3">
            <div><span className="label">Buyer discount %</span><input type="number" min={0} max={90} className="input" value={edit.discount} onChange={(e) => setEdit({ ...edit, discount: e.target.value })} /></div>
            {edit.hasCreator && <div><span className="label">Creator commission % of profit</span><input type="number" min={0} max={100} className="input" value={edit.commission} onChange={(e) => setEdit({ ...edit, commission: e.target.value })} /></div>}
            <div><span className="label">Max uses (empty = unlimited)</span><input type="number" min={1} className="input" value={edit.maxUses} onChange={(e) => setEdit({ ...edit, maxUses: e.target.value })} /></div>
            <button className="btn-primary w-full" onClick={saveEdit} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save changes</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
