-- ============================================================================
-- 004 · Admin can edit everything
-- Run AFTER 001, 002, 003. Safe to run twice.
--   * store info (name, logo, footer, contact links) in store_settings
--   * editable categories table
--   * product sort order
--   * wallet adjustment RPC (audited)
-- ============================================================================

-- 1. Store info ---------------------------------------------------------------
alter table public.store_settings
  add column if not exists store_name text not null default 'Dinar Pay',
  add column if not exists tagline text,
  add column if not exists footer_text text,
  add column if not exists support_email text,
  add column if not exists whatsapp text,
  add column if not exists discord_invite text,
  add column if not exists instagram text,
  add column if not exists tiktok text,
  add column if not exists facebook text;

update public.store_settings
   set tagline = coalesce(tagline, 'Game top-ups, gift cards, AI tools and streaming plans. Paid in dinars, delivered fast.')
 where id = 1;

create or replace function public.public_store_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'support_online', s.support_online,
    'sla_minutes', coalesce((
      select greatest(1, round(avg(extract(epoch from (fm.first_reply - t.created_at)) / 60)))::int
      from public.tickets t
      join lateral (select min(m.created_at) as first_reply from public.ticket_messages m
                    where m.ticket_id = t.id and m.sender_type = 'admin') fm on fm.first_reply is not null
      where t.created_at > now() - interval '14 days'), s.sla_response_minutes),
    'usd_to_tnd_rate', s.usd_to_tnd_rate,
    'custom_fee_percent', s.custom_fee_percent,
    'maintenance_mode', s.maintenance_mode,
    'announcement_banner', s.announcement_banner,
    'orders_completed', (select count(*) from public.orders where status = 'completed'),
    'store_name', s.store_name,
    'tagline', s.tagline,
    'footer_text', s.footer_text,
    'support_email', s.support_email,
    'whatsapp', s.whatsapp,
    'discord_invite', s.discord_invite,
    'instagram', s.instagram,
    'tiktok', s.tiktok,
    'facebook', s.facebook)
  from public.store_settings s where s.id = 1;
$$;

-- 2. Product order ------------------------------------------------------------
alter table public.products add column if not exists sort_order int not null default 0;

-- 3. Categories ---------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null unique,
  tagline text,
  gradient_from text not null default '#3B66D6',
  gradient_to text not null default '#1B3374',
  icon text not null default 'gamepad',
  sort_order int not null default 0,
  is_active boolean not null default true
);

alter table public.categories enable row level security;
drop policy if exists categories_read on public.categories;
drop policy if exists categories_admin on public.categories;
create policy categories_read on public.categories for select to anon, authenticated using (is_active or public.is_staff());
create policy categories_admin on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;

insert into public.categories (slug, name, tagline, gradient_from, gradient_to, icon, sort_order) values
  ('games',         'Games',         'Game keys and in-game currency',          '#5B5BD6', '#2E2A7A', 'gamepad', 1),
  ('gift-cards',    'Gift Cards',    'Steam, PSN and more, delivered as keys',  '#3B66D6', '#1B3374', 'gift',    2),
  ('streaming',     'Streaming',     'Netflix, Spotify, Shahid and friends',    '#0E8AA8', '#134E63', 'play',    3),
  ('ai-tools',      'AI Tools',      'Claude, ChatGPT and other AI plans',      '#4F86F0', '#23419B', 'cpu',     4),
  ('subscriptions', 'Subscriptions', 'Discord Nitro and monthly plans',         '#7C5CE0', '#40297F', 'crown',   5),
  ('top-ups',       'Top ups',       'Valorant, League and USD top-ups',        '#1E7FD8', '#124A86', 'zap',     6)
on conflict (slug) do nothing;

-- 4. Wallet adjustment (admin only, audited by the existing wallet trigger) ---
alter table public.wallet_transactions drop constraint if exists wallet_transactions_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_type_check
  check (type in ('topup','purchase','cashback','affiliate_commission','refund','adjustment'));

create or replace function public.admin_adjust_wallet(p_user_id uuid, p_amount numeric, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null, true); v_balance numeric;
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 then raise exception 'INVALID_AMOUNT'; end if;
  if p_note is null or length(btrim(p_note)) < 3 then raise exception 'NOTE_REQUIRED'; end if;
  select wallet_balance_tnd into v_balance from public.profiles where id = p_user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  if v_balance + p_amount < 0 then raise exception 'INSUFFICIENT_WALLET'; end if;
  perform public._wallet_apply(p_user_id, p_amount, 'adjustment', 'Admin adjustment · ' || left(btrim(p_note), 120));
  perform public._audit(v_actor, 'wallet.adjust', 'profile', p_user_id::text,
                        jsonb_build_object('amount', p_amount, 'note', btrim(p_note)));
  return jsonb_build_object('balance', v_balance + p_amount);
end $$;
revoke all on function public.admin_adjust_wallet(uuid, numeric, text) from public;
grant execute on function public.admin_adjust_wallet(uuid, numeric, text) to authenticated;

-- 5. Admin can remove UNSOLD keys (never read them) ---------------------------
create or replace function public.admin_clear_unsold_keys(p_variant_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null, true); v_n int;
begin
  delete from public.digital_keys where variant_id = p_variant_id and not is_sold;
  get diagnostics v_n = row_count;
  perform public._audit(v_actor, 'keys.clear_unsold', 'variant', p_variant_id::text, jsonb_build_object('deleted', v_n));
  return v_n;
end $$;
revoke all on function public.admin_clear_unsold_keys(uuid) from public;
grant execute on function public.admin_clear_unsold_keys(uuid) to authenticated;
