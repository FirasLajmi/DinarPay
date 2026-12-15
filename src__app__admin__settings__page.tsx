'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useToast } from '@/lib/toast';
import { friendlyError } from '@/lib/utils';
import type { StoreSettings } from '@/lib/types';

export default function SettingsPage() {
  const sb = useMemo(() => supabaseBrowser(), []);
  const toast = useToast();
  const [s, setS] = useState<StoreSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [roleEmail, setRoleEmail] = useState('');
  const [role, setRole] = useState<'user' | 'staff' | 'admin'>('staff');
  const [staff, setStaff] = useState<{ id: string; email: string | null; username: string | null; role: string }[]>([]);

  const loadStaff = () => sb.from('profiles').select('id, email, username, role').in('role', ['staff', 'admin']).order('role').then(({ data }) => setStaff(data ?? []));
  useEffect(() => {
    sb.from('store_settings').select('*').eq('id', 1).maybeSingle().then(({ data }) => setS(data as StoreSettings));
    loadStaff();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sb]);

  if (!s) return <Skeleton className="h-96" />;
  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => setS({ ...s, [k]: v });

  async function save() {
    if (!s) return;
    setSaving(true);
    const { id, ...rest } = s;
    const { error } = await sb.from('store_settings').update({
      ...rest,
      usd_to_tnd_rate: Number(s.usd_to_tnd_rate), custom_fee_percent: Number(s.custom_fee_percent), default_margin_percent: Number(s.default_margin_percent),
      default_referral_discount_percent: Number(s.default_referral_discount_percent), default_referral_commission_percent: Number(s.default_referral_commission_percent),
      sla_response_minutes: Number(s.sla_response_minutes), announcement_banner: s.announcement_banner?.trim() || null,
      store_name: s.store_name?.trim() || 'Dinar Pay',
      tagline: s.tagline?.trim() || null, footer_text: s.footer_text?.trim() || null, support_email: s.support_email?.trim() || null,
      whatsapp: s.whatsapp?.trim() || null, discord_invite: s.discord_invite?.trim() || null,
      instagram: s.instagram?.trim() || null, tiktok: s.tiktok?.trim() || null, facebook: s.facebook?.trim() || null,
      d17_number: s.d17_number?.trim() || null, flouci_id: s.flouci_id?.trim() || null, sobflous_id: s.sobflous_id?.trim() || null, bank_rib: s.bank_rib?.trim() || null,
    }).eq('id', id);
    setSaving(false);
    if (error) return toast.error(error.message.includes('column') ? 'Run 004_admin_everything.sql in Supabase first.' : friendlyError(error));
    toast.success('Settings saved. The store updates within a minute.');
  }

  async function changeRole() {
    const { error } = await sb.rpc('admin_set_role', { p_email: roleEmail, p_role: role });
    if (error) return toast.error(friendlyError(error));
    toast.success(`${roleEmail} is now ${role}`);
    setRoleEmail('');
    loadStaff();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h1">Settings</h1>
        <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save changes</button>
      </div>

      <Card title="Store details">
        <div className="grid gap-3 sm:grid-cols-2">
          <Txt label="Store name" value={s.store_name} onChange={(v) => set('store_name', v)} />
          <Txt label="Tagline (footer)" value={s.tagline} onChange={(v) => set('tagline', v)} />
          <Txt label="Footer text" value={s.footer_text} onChange={(v) => set('footer_text', v)} />
          <Txt label="Support email" value={s.support_email} onChange={(v) => set('support_email', v)} />
          <Txt label="WhatsApp number or link" value={s.whatsapp} onChange={(v) => set('whatsapp', v)} />
          <Txt label="Discord invite link" value={s.discord_invite} onChange={(v) => set('discord_invite', v)} />
          <Txt label="Instagram link" value={s.instagram} onChange={(v) => set('instagram', v)} />
          <Txt label="TikTok link" value={s.tiktok} onChange={(v) => set('tiktok', v)} />
          <Txt label="Facebook link" value={s.facebook} onChange={(v) => set('facebook', v)} />
        </div>
        <p className="text-xs text-zinc-500">Empty fields are hidden on the store. Logo, home banners and product images are in Storefront and Inventory.</p>
      </Card>

      <Card title="Pricing">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Num label="USD → TND rate" step="0.01" value={s.usd_to_tnd_rate} onChange={(v) => set('usd_to_tnd_rate', v)} />
          <Num label="Custom USD fee %" step="0.5" value={s.custom_fee_percent} onChange={(v) => set('custom_fee_percent', v)} />
          <Num label="Dynamic price margin %" step="0.5" value={s.default_margin_percent} onChange={(v) => set('default_margin_percent', v)} />
          <Num label="Referral buyer discount %" step="0.5" value={s.default_referral_discount_percent} onChange={(v) => set('default_referral_discount_percent', v)} />
          <Num label="Referral commission % of profit" step="0.5" value={s.default_referral_commission_percent} onChange={(v) => set('default_referral_commission_percent', v)} />
        </div>
        <p className="text-xs text-zinc-500">Changing the rate or margin instantly re-prices every dynamic-rate variant.</p>
      </Card>

      <Card title="Payment destinations shown at checkout">
        <div className="grid gap-3 sm:grid-cols-2">
          <Txt label="D17 number" value={s.d17_number} onChange={(v) => set('d17_number', v)} />
          <Txt label="Flouci ID" value={s.flouci_id} onChange={(v) => set('flouci_id', v)} />
          <Txt label="Sobflous ID" value={s.sobflous_id} onChange={(v) => set('sobflous_id', v)} />
          <Txt label="Bank RIB" value={s.bank_rib} onChange={(v) => set('bank_rib', v)} />
        </div>
      </Card>

      <Card title="Storefront">
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle label="Show tickets and live chat on the website (off = only Discord handles tickets)" checked={s.show_tickets === true} onChange={(v) => set('show_tickets', v)} />
          <Toggle label="Staff online (shows live badge on the homepage)" checked={s.support_online} onChange={(v) => set('support_online', v)} />
          <Toggle label="Maintenance mode (customers see a maintenance page)" checked={s.maintenance_mode} onChange={(v) => set('maintenance_mode', v)} />
          <Num label="Fallback SLA (minutes)" step="1" value={s.sla_response_minutes} onChange={(v) => set('sla_response_minutes', v)} />
          <Txt label="Announcement banner (empty to hide)" value={s.announcement_banner} onChange={(v) => set('announcement_banner', v)} />
        </div>
      </Card>

      <Card title="Staff & roles">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1"><span className="label">User email</span><input type="email" className="input" value={roleEmail} onChange={(e) => setRoleEmail(e.target.value)} /></div>
          <div><span className="label">Role</span><select className="input" value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="staff">Staff</option><option value="admin">Admin</option><option value="user">User</option></select></div>
          <button className="btn-primary" onClick={changeRole} disabled={!roleEmail}>Apply (audited)</button>
        </div>
        <ul className="divide-y divide-line text-sm">
          {staff.map((p) => <li key={p.id} className="flex justify-between py-2"><span>{p.username} <span className="text-zinc-500">{p.email}</span></span><span className="badge border-line capitalize">{p.role}</span></li>)}
        </ul>
        <p className="text-xs text-zinc-500">Staff must link their Discord account (Dashboard → Connections) to approve payments and run /deliver from Discord.</p>
      </Card>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card space-y-3 p-4"><h2 className="font-display font-bold">{title}</h2>{children}</section>;
}
function Num({ label, value, onChange, step }: { label: string; value: number; onChange: (v: number) => void; step: string }) {
  return <div><span className="label">{label}</span><input type="number" step={step} min="0" className="input" value={value} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}
function Txt({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string) => void }) {
  return <div><span className="label">{label}</span><input className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></div>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm"><span>{label}</span><input type="checkbox" className="h-4 w-4 accent-[#2B4C9B]" checked={checked} onChange={(e) => onChange(e.target.checked)} /></label>;
}
