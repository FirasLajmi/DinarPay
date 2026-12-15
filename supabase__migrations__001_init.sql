-- ============================================================================
-- DINAR PAY — 001_init.sql
-- Tunisian digital gaming marketplace · TND wallet · Discord-synced support
-- Run once on a fresh Supabase project (SQL editor or `supabase db push`).
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists fuzzystrmatch with schema extensions;
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net not available (%). Discord sync triggers will be no-ops.', sqlerrm;
end $$;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table public.store_settings (
  id int primary key default 1 check (id = 1),
  usd_to_tnd_rate numeric(10,4) not null default 3.45 check (usd_to_tnd_rate > 0),
  custom_fee_percent numeric(6,2) not null default 8.0 check (custom_fee_percent >= 0),
  default_margin_percent numeric(6,2) not null default 10.0 check (default_margin_percent >= 0),
  default_referral_discount_percent numeric(6,2) not null default 5.0 check (default_referral_discount_percent between 0 and 90),
  default_referral_commission_percent numeric(6,2) not null default 10.0 check (default_referral_commission_percent between 0 and 100),
  d17_number text,
  flouci_id text,
  sobflous_id text,
  bank_rib text,
  support_online boolean not null default true,
  sla_response_minutes int not null default 10 check (sla_response_minutes > 0),
  maintenance_mode boolean not null default false,
  announcement_banner text
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text,
  discord_id text unique,
  discord_username text,
  discord_avatar text,
  wallet_balance_tnd numeric(12,2) not null default 0 check (wallet_balance_tnd >= 0),
  total_spent_tnd numeric(12,2) not null default 0,
  vip_tier text not null default 'Iron' check (vip_tier in ('Iron','Gold','Ascendant','Radiant')),
  referral_code text unique,
  referred_by uuid references public.profiles(id),
  role text not null default 'user' check (role in ('user','staff','admin')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  category text not null,
  game_tag text,
  image_url text,
  input_schema jsonb not null default '{"requires_riot_id": false, "regions": []}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  price_tnd numeric(12,2) not null default 0 check (price_tnd >= 0),
  supplier_cost_usd numeric(12,2) not null default 0 check (supplier_cost_usd >= 0),
  use_dynamic_rate boolean not null default false,
  delivery_type text not null check (delivery_type in ('instant_key','manual_topup')),
  is_active boolean not null default true
);

create table public.digital_keys (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  code_value text not null,
  is_sold boolean not null default false,
  order_item_id uuid,
  sold_at timestamptz,
  unique (variant_id, code_value)
);

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code)),
  discount_percent numeric(5,2) not null check (discount_percent between 0 and 90),
  affiliate_user_id uuid references public.profiles(id),
  affiliate_commission_percent numeric(5,2) not null default 0 check (affiliate_commission_percent between 0 and 100),
  max_uses int,
  used_count int not null default 0,
  is_active boolean not null default true
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number serial unique not null,
  user_id uuid not null references public.profiles(id),
  subtotal_tnd numeric(12,2) not null default 0,
  discount_tnd numeric(12,2) not null default 0,
  total_tnd numeric(12,2) not null default 0,
  profit_tnd numeric(12,2) not null default 0,
  promo_code_id uuid references public.promo_codes(id),
  promo_code_text text,
  affiliate_user_id uuid references public.profiles(id),
  affiliate_commission_percent numeric(5,2) not null default 0,
  payment_method text not null check (payment_method in ('wallet','d17','flouci','sobflous','bank')),
  payment_reference text,
  payment_proof_url text,
  payment_submitted_at timestamptz,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','verifying','processing','completed','rejected','refunded')),
  reject_reason text,
  rewards_granted boolean not null default false,
  ticket_id uuid,
  created_at timestamptz not null default now()
);
alter sequence public.orders_order_number_seq restart with 1001;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  variant_id uuid references public.product_variants(id),
  custom_payload jsonb,
  quantity int not null default 1 check (quantity > 0),
  unit_price_tnd numeric(12,2) not null,
  target_account_info jsonb not null default '{}',
  delivered_code text,
  fulfillment_status text not null default 'pending' check (fulfillment_status in ('pending','delivered')),
  revealed_at timestamptz
);
alter table public.digital_keys
  add constraint digital_keys_order_item_fk foreign key (order_item_id) references public.order_items(id) on delete set null;

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  amount_tnd numeric(12,2) not null,
  type text not null check (type in ('topup','purchase','cashback','affiliate_commission','refund')),
  reference text,
  status text not null default 'completed' check (status in ('pending','completed','rejected')),
  proof_url text,
  payment_method text,
  payment_reference text,
  order_id uuid references public.orders(id),
  created_at timestamptz not null default now()
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number serial unique not null,
  user_id uuid references public.profiles(id),
  discord_user_id text,
  order_id uuid references public.orders(id),
  discord_channel_id text unique,
  subject text not null,
  category text not null default 'general' check (category in ('order','custom_usd','general')),
  status text not null default 'open' check (status in ('open','closed')),
  transcript_url text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.orders
  add constraint orders_ticket_fk foreign key (ticket_id) references public.tickets(id) on delete set null;

create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sender_type text not null check (sender_type in ('user','admin','discord','system')),
  sender_name text not null default 'User',
  sender_avatar text,
  content text not null default '',
  attachment_url text,
  discord_message_id text unique,
  relayed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.ticket_reads (
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (ticket_id, user_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.internal_config (
  key text primary key,
  value text not null
);

insert into public.store_settings (id, d17_number, flouci_id, sobflous_id, bank_rib)
values (1, '+216 20 000 000', 'dinarpay@flouci', 'dinarpay@sobflous', '08 006 0000000000000 00')
on conflict (id) do nothing;

-- ============================================================================
-- 2. INDEXES
-- ============================================================================
create index idx_variants_product on public.product_variants(product_id);
create index idx_keys_available on public.digital_keys(variant_id) where not is_sold;
create index idx_orders_user on public.orders(user_id, created_at desc);
create index idx_orders_status on public.orders(status, created_at desc);
create unique index uq_orders_payment_reference on public.orders (lower(btrim(payment_reference)))
  where payment_reference is not null and status <> 'rejected';
create index idx_order_items_order on public.order_items(order_id);
create index idx_wallet_user on public.wallet_transactions(user_id, created_at desc);
create index idx_wallet_pending on public.wallet_transactions(status) where status = 'pending';
create index idx_tickets_user on public.tickets(user_id, last_message_at desc);
create index idx_tickets_discord_user on public.tickets(discord_user_id) where user_id is null;
create index idx_tickets_status on public.tickets(status, last_message_at desc);
create index idx_msgs_ticket on public.ticket_messages(ticket_id, created_at);
create index idx_audit_created on public.audit_logs(created_at desc);
create index idx_audit_entity on public.audit_logs(entity_type, entity_id);

-- ============================================================================
-- 3. HELPERS
-- ============================================================================
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('staff','admin') from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public._audit(p_actor uuid, p_action text, p_entity_type text, p_entity_id text, p_meta jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, p_action, p_entity_type, p_entity_id, coalesce(p_meta, '{}'));
$$;

-- Resolves + authorises the acting staff member. Browser callers act as themselves;
-- the service role (Edge Functions) must pass a staff profile id.
create or replace function public._require_staff(p_actor uuid, p_admin_only boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_actor uuid; v_role text;
begin
  if auth.uid() is not null then
    if p_actor is not null and p_actor <> auth.uid() then raise exception 'FORBIDDEN'; end if;
    v_actor := auth.uid();
  else
    v_actor := p_actor;
  end if;
  select role into v_role from public.profiles where id = v_actor;
  if v_role is null or (p_admin_only and v_role <> 'admin') or v_role not in ('staff','admin') then
    raise exception 'FORBIDDEN';
  end if;
  return v_actor;
end $$;

create or replace function public._norm_ref(p text) returns text
language sql immutable as $$ select lower(regexp_replace(coalesce(p,''), '[^a-zA-Z0-9]', '', 'g')); $$;

create or replace function public.vip_tier_for(p_total numeric) returns text
language sql immutable as $$
  select case when p_total >= 2000 then 'Radiant' when p_total >= 750 then 'Ascendant'
              when p_total >= 250 then 'Gold' else 'Iron' end;
$$;

create or replace function public.vip_rate(p_tier text) returns numeric
language sql immutable as $$
  select case p_tier when 'Radiant' then 5.0 when 'Ascendant' then 3.0 when 'Gold' then 1.5 else 0 end;
$$;

-- ============================================================================
-- 4. TRIGGERS
-- ============================================================================

-- 4.1 VIP tier auto-calculation
create or replace function public.trg_profiles_tier() returns trigger
language plpgsql as $$
begin
  new.vip_tier := public.vip_tier_for(new.total_spent_tnd);
  return new;
end $$;
create trigger profiles_tier before insert or update of total_spent_tnd on public.profiles
  for each row execute function public.trg_profiles_tier();

-- 4.2 Role-change audit
create or replace function public.trg_profiles_role_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    perform public._audit(auth.uid(), 'role.changed', 'profile', new.id::text,
      jsonb_build_object('from', old.role, 'to', new.role, 'email', new.email));
  end if;
  return new;
end $$;
create trigger profiles_role_audit after update of role on public.profiles
  for each row execute function public.trg_profiles_role_audit();

-- 4.3 New auth user -> profile (+ Discord provider claim)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_provider text := coalesce(new.raw_app_meta_data->>'provider', 'email');
  v_discord_id text;
  v_referrer uuid;
  v_username text;
begin
  v_username := coalesce(nullif(btrim(v_meta->>'username'), ''), nullif(v_meta->>'full_name', ''),
                         nullif(v_meta->>'name', ''), split_part(coalesce(new.email, 'player'), '@', 1));
  if nullif(v_meta->>'referral_code', '') is not null then
    select id into v_referrer from public.profiles where referral_code = upper(btrim(v_meta->>'referral_code'));
  end if;
  if v_provider = 'discord' then
    v_discord_id := nullif(coalesce(v_meta->>'provider_id', v_meta->>'sub'), '');
    if v_discord_id is not null and exists (select 1 from public.profiles where discord_id = v_discord_id) then
      v_discord_id := null;
    end if;
  end if;

  insert into public.profiles (id, email, username, discord_id, discord_username, discord_avatar, referral_code, referred_by, role)
  values (new.id, new.email, left(v_username, 40), v_discord_id,
          case when v_discord_id is not null then coalesce(v_meta->>'full_name', v_meta->>'name') end,
          case when v_discord_id is not null then v_meta->>'avatar_url' end,
          upper(substr(md5(random()::text || new.id::text), 1, 8)), v_referrer,
          case when lower(new.email) = 'firaslajmi0@gmail.com' then 'admin' else 'user' end);

  if v_discord_id is not null then
    update public.tickets set user_id = new.id where discord_user_id = v_discord_id and user_id is null;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4.4 Dynamic USD->TND pricing for variants (rounded up to nearest 0.5 TND)
create or replace function public.trg_variant_price() returns trigger
language plpgsql security definer set search_path = public as $$
declare s public.store_settings%rowtype;
begin
  if new.use_dynamic_rate then
    select * into s from public.store_settings where id = 1;
    new.price_tnd := ceil(new.supplier_cost_usd * s.usd_to_tnd_rate * (1 + s.default_margin_percent / 100) * 2) / 2;
  end if;
  return new;
end $$;
create trigger variants_price before insert or update on public.product_variants
  for each row execute function public.trg_variant_price();

create or replace function public.trg_settings_reprice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.usd_to_tnd_rate is distinct from old.usd_to_tnd_rate
     or new.default_margin_percent is distinct from old.default_margin_percent then
    update public.product_variants set supplier_cost_usd = supplier_cost_usd where use_dynamic_rate;
    perform public._audit(auth.uid(), 'settings.rate_changed', 'store_settings', '1',
      jsonb_build_object('rate', new.usd_to_tnd_rate, 'margin', new.default_margin_percent));
  end if;
  return new;
end $$;
create trigger settings_reprice after update on public.store_settings
  for each row execute function public.trg_settings_reprice();

-- 4.5 Immutable audit log
create or replace function public.trg_audit_immutable() returns trigger
language plpgsql as $$ begin raise exception 'audit_logs is append-only'; end $$;
create trigger audit_no_update before update or delete on public.audit_logs
  for each row execute function public.trg_audit_immutable();

-- 4.6 Wallet ledger audit
create or replace function public.trg_wallet_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(auth.uid(),
    case when new.status = 'pending' then 'wallet.topup_requested'
         when new.amount_tnd >= 0 then 'wallet.credit' else 'wallet.debit' end,
    'wallet_transaction', new.id::text,
    jsonb_build_object('user_id', new.user_id, 'amount_tnd', new.amount_tnd, 'type', new.type,
                       'status', new.status, 'reference', new.reference));
  return new;
end $$;
create trigger wallet_audit after insert on public.wallet_transactions
  for each row execute function public.trg_wallet_audit();

-- 4.7 Discord bridge notifications (pg_net -> discord-ticket-bridge)
create or replace function public._notify_bridge(p_payload jsonb) returns void
language plpgsql security definer set search_path = public, net as $$
declare v_url text; v_secret text;
begin
  select value into v_url from public.internal_config where key = 'bridge_url';
  select value into v_secret from public.internal_config where key = 'internal_webhook_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := p_payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret));
exception when others then
  raise warning 'bridge notify failed: %', sqlerrm;   -- never block business transactions on Discord
end $$;

create or replace function public.trg_ticket_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify_bridge(jsonb_build_object('action', 'create_ticket', 'ticket_id', new.id));
  return new;
end $$;
create trigger tickets_bridge after insert on public.tickets
  for each row when (new.discord_channel_id is null) execute function public.trg_ticket_created();

-- Identity enforcement for browser inserts + last_message_at + relay
-- SECURITY INVOKER on purpose: current_user is then the real caller ('authenticated' for browser inserts,
-- the table owner inside SECURITY DEFINER RPCs), which is how trusted server-side inserts are told apart.
create or replace function public.trg_msg_before() returns trigger
language plpgsql set search_path = public as $$
declare t public.tickets%rowtype; p public.profiles%rowtype;
begin
  if current_user in ('authenticated', 'anon') then
    select * into t from public.tickets where id = new.ticket_id;
    select * into p from public.profiles where id = auth.uid();
    new.sender_type := case when p.role in ('staff','admin') and t.user_id is distinct from auth.uid()
                            then 'admin' else 'user' end;
    new.sender_name := coalesce(p.username, p.discord_username, 'User');
    new.sender_avatar := p.discord_avatar;
    new.discord_message_id := null;
    new.relayed_at := null;
    new.content := left(coalesce(new.content, ''), 4000);
    if new.attachment_url is not null and new.attachment_url !~ '^storage://ticket-attachments/' then
      new.attachment_url := null;
    end if;
    if new.content = '' and new.attachment_url is null then raise exception 'EMPTY_MESSAGE'; end if;
  end if;
  return new;
end $$;
create trigger ticket_messages_before before insert on public.ticket_messages
  for each row execute function public.trg_msg_before();

create or replace function public.trg_msg_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.tickets set last_message_at = new.created_at where id = new.ticket_id;
  if new.discord_message_id is null and new.sender_type <> 'discord' and new.relayed_at is null then
    perform public._notify_bridge(jsonb_build_object('action', 'relay_message', 'message_id', new.id));
  end if;
  return new;
end $$;
create trigger ticket_messages_after after insert on public.ticket_messages
  for each row execute function public.trg_msg_after();

create or replace function public.trg_order_verifying() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify_bridge(jsonb_build_object('action', 'order_submitted', 'order_id', new.id));
  return new;
end $$;
create trigger orders_bridge after update of status on public.orders
  for each row when (old.status is distinct from new.status and new.status = 'verifying')
  execute function public.trg_order_verifying();

create or replace function public.trg_topup_pending() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify_bridge(jsonb_build_object('action', 'topup_submitted', 'tx_id', new.id));
  return new;
end $$;
create trigger wallet_topup_bridge after insert on public.wallet_transactions
  for each row when (new.type = 'topup' and new.status = 'pending') execute function public.trg_topup_pending();

-- ============================================================================
-- 5. INTERNAL BUILDING BLOCKS (not callable by clients)
-- ============================================================================

create or replace function public._wallet_apply(p_user uuid, p_amount numeric, p_type text, p_ref text,
                                                p_order uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  update public.profiles set wallet_balance_tnd = wallet_balance_tnd + p_amount where id = p_user;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.wallet_transactions(user_id, amount_tnd, type, reference, status, order_id)
  values (p_user, p_amount, p_type, p_ref, 'completed', p_order) returning id into v_id;
  return v_id;
end $$;

create or replace function public._build_order(p_user_id uuid, p_items jsonb, p_promo text,
                                               p_method text, p_status text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  s public.store_settings%rowtype;
  v_order_id uuid := gen_random_uuid();
  it jsonb; v_qty int; v_variant public.product_variants%rowtype; v_product public.products%rowtype;
  v_target jsonb; v_region text; v_riot text; v_regions jsonb; v_text text;
  v_custom jsonb; v_usd numeric; v_base numeric; v_fee numeric;
  v_subtotal numeric := 0; v_cost numeric := 0; v_available int; i int;
  v_promo public.promo_codes%rowtype;
  v_disc_pct numeric := 0; v_aff uuid; v_comm numeric := 0; v_promo_id uuid; v_promo_txt text;
  v_discount numeric; v_total numeric;
begin
  select * into s from public.store_settings where id = 1;
  if s.maintenance_mode then raise exception 'STORE_MAINTENANCE'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;
  if jsonb_array_length(p_items) > 20 then raise exception 'CART_TOO_LARGE'; end if;

  insert into public.orders(id, user_id, payment_method, status) values (v_order_id, p_user_id, p_method, p_status);

  for it in select * from jsonb_array_elements(p_items) loop
    if it ? 'custom' then
      v_custom := it->'custom';
      v_usd := (v_custom->>'usd_amount')::numeric;
      if v_usd is null or v_usd < 1 or v_usd > 500 then raise exception 'INVALID_USD_AMOUNT'; end if;
      if btrim(coalesce(v_custom->>'platform', '')) = '' or btrim(coalesce(v_custom->>'target', '')) = '' then
        raise exception 'INVALID_CUSTOM_TARGET';
      end if;
      v_base := round(v_usd * s.usd_to_tnd_rate, 2);
      v_fee := round(v_base * s.custom_fee_percent / 100, 2);
      insert into public.order_items(order_id, variant_id, custom_payload, quantity, unit_price_tnd, target_account_info)
      values (v_order_id, null,
              jsonb_build_object('usd_amount', v_usd, 'platform', left(btrim(v_custom->>'platform'), 80),
                                 'target', left(btrim(v_custom->>'target'), 300), 'rate', s.usd_to_tnd_rate,
                                 'base_tnd', v_base, 'fee_tnd', v_fee),
              1, v_base + v_fee,
              jsonb_strip_nulls(jsonb_build_object('credentials', nullif(left(coalesce(v_custom->>'credentials', ''), 500), ''))));
      v_subtotal := v_subtotal + v_base + v_fee;
      v_cost := v_cost + v_base;
    else
      v_qty := coalesce((it->>'quantity')::int, 1);
      if v_qty < 1 or v_qty > 10 then raise exception 'INVALID_QUANTITY'; end if;
      select * into v_variant from public.product_variants where id = (it->>'variant_id')::uuid and is_active;
      if not found then raise exception 'VARIANT_NOT_FOUND'; end if;
      select * into v_product from public.products where id = v_variant.product_id and is_active;
      if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;

      v_target := coalesce(it->'target', '{}'::jsonb);
      v_region := null; v_riot := null; v_text := null;
      v_regions := coalesce(v_product.input_schema->'regions', '[]'::jsonb);
      if jsonb_array_length(v_regions) > 0 then
        v_region := v_target->>'region';
        if v_region is null or not (v_regions ? v_region) then raise exception 'INVALID_REGION'; end if;
      end if;
      if coalesce((v_product.input_schema->>'requires_riot_id')::boolean, false) then
        v_riot := btrim(coalesce(v_target->>'riot_id', ''));
        if v_riot !~ '^[a-zA-Z0-9 ]{3,16}#[a-zA-Z0-9]{3,5}$' then raise exception 'INVALID_RIOT_ID'; end if;
      end if;
      if coalesce((v_product.input_schema->>'requires_target')::boolean, false) then
        v_text := btrim(coalesce(v_target->>'target', ''));
        if length(v_text) < 3 then raise exception 'INVALID_CUSTOM_TARGET'; end if;
      end if;
      v_target := jsonb_strip_nulls(jsonb_build_object(
        'riot_id', v_riot, 'region', v_region, 'target', left(v_text, 300),
        'email', nullif(left(btrim(coalesce(v_target->>'email', '')), 120), ''),
        'profile_link', nullif(left(btrim(coalesce(v_target->>'profile_link', '')), 300), '')));

      if v_variant.delivery_type = 'instant_key' then
        select count(*) into v_available from public.digital_keys where variant_id = v_variant.id and not is_sold;
        if v_available < v_qty then raise exception 'OUT_OF_STOCK'; end if;
        for i in 1..v_qty loop
          insert into public.order_items(order_id, variant_id, quantity, unit_price_tnd, target_account_info)
          values (v_order_id, v_variant.id, 1, v_variant.price_tnd, v_target);
        end loop;
      else
        insert into public.order_items(order_id, variant_id, quantity, unit_price_tnd, target_account_info)
        values (v_order_id, v_variant.id, v_qty, v_variant.price_tnd, v_target);
      end if;
      v_subtotal := v_subtotal + v_variant.price_tnd * v_qty;
      v_cost := v_cost + v_variant.supplier_cost_usd * s.usd_to_tnd_rate * v_qty;
    end if;
  end loop;

  if p_promo is not null and btrim(p_promo) <> '' then
    v_promo_txt := upper(btrim(p_promo));
    select * into v_promo from public.promo_codes where code = v_promo_txt and is_active for update;
    if found then
      if v_promo.max_uses is not null and v_promo.used_count >= v_promo.max_uses then raise exception 'PROMO_EXHAUSTED'; end if;
      if v_promo.affiliate_user_id = p_user_id then raise exception 'PROMO_OWN_CODE'; end if;
      v_disc_pct := v_promo.discount_percent; v_promo_id := v_promo.id;
      v_aff := v_promo.affiliate_user_id; v_comm := v_promo.affiliate_commission_percent;
      update public.promo_codes set used_count = used_count + 1 where id = v_promo.id;
    else
      select id into v_aff from public.profiles where referral_code = v_promo_txt;
      if v_aff is null then raise exception 'PROMO_INVALID'; end if;
      if v_aff = p_user_id then raise exception 'PROMO_OWN_CODE'; end if;
      v_disc_pct := s.default_referral_discount_percent; v_comm := s.default_referral_commission_percent;
    end if;
  end if;

  v_discount := round(v_subtotal * v_disc_pct / 100, 2);
  v_total := v_subtotal - v_discount;
  update public.orders set subtotal_tnd = v_subtotal, discount_tnd = v_discount, total_tnd = v_total,
         profit_tnd = round(v_total - v_cost, 2), promo_code_id = v_promo_id, promo_code_text = v_promo_txt,
         affiliate_user_id = v_aff, affiliate_commission_percent = v_comm
   where id = v_order_id;
  return v_order_id;
end $$;

-- Opens (once) a synced Discord + website ticket for orders that need human fulfilment.
create or replace function public._ensure_order_ticket(p_order_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_ticket uuid;
begin
  select * into o from public.orders where id = p_order_id for update;
  if o.ticket_id is not null then return o.ticket_id; end if;
  if not exists (
    select 1 from public.order_items oi left join public.product_variants v on v.id = oi.variant_id
    where oi.order_id = p_order_id and (oi.variant_id is null or v.delivery_type = 'manual_topup')
  ) then return null; end if;
  insert into public.tickets(user_id, order_id, subject, category)
  values (o.user_id, o.id, 'Order #' || o.order_number || ' fulfillment',
          case when exists (select 1 from public.order_items where order_id = o.id and variant_id is null)
               then 'custom_usd' else 'order' end)
  returning id into v_ticket;
  update public.orders set ticket_id = v_ticket where id = o.id;
  insert into public.ticket_messages(ticket_id, sender_type, sender_name, content)
  values (v_ticket, 'system', 'Dinar Pay',
          'Order #' || o.order_number || ' received. A staff member will process your top-up in this chat. You can reply here or from Discord.');
  return v_ticket;
end $$;

create or replace function public._claim_keys(p_order_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_key public.digital_keys%rowtype; n int := 0;
begin
  for r in
    select oi.id, oi.variant_id from public.order_items oi
    join public.product_variants v on v.id = oi.variant_id
    where oi.order_id = p_order_id and v.delivery_type = 'instant_key' and oi.fulfillment_status = 'pending'
    order by oi.id
  loop
    select * into v_key from public.digital_keys
     where variant_id = r.variant_id and not is_sold
     order by id limit 1 for update skip locked;
    if not found then raise exception 'OUT_OF_STOCK'; end if;
    update public.digital_keys set is_sold = true, order_item_id = r.id, sold_at = now() where id = v_key.id;
    update public.order_items set delivered_code = v_key.code_value, fulfillment_status = 'delivered' where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public._grant_rewards(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_tier text; v_cashback numeric; v_comm numeric;
begin
  select * into o from public.orders where id = p_order_id for update;
  if o.rewards_granted then return; end if;
  select vip_tier into v_tier from public.profiles where id = o.user_id for update;
  v_cashback := round(o.total_tnd * public.vip_rate(v_tier) / 100, 2);
  update public.orders set rewards_granted = true where id = o.id;
  update public.profiles set total_spent_tnd = total_spent_tnd + o.total_tnd where id = o.user_id;
  if v_cashback > 0 then
    perform public._wallet_apply(o.user_id, v_cashback, 'cashback', 'VIP cashback · Order #' || o.order_number, o.id);
  end if;
  if o.affiliate_user_id is not null and o.profit_tnd > 0 and o.affiliate_commission_percent > 0 then
    v_comm := round(o.profit_tnd * o.affiliate_commission_percent / 100, 2);
    if v_comm > 0 then
      perform public._wallet_apply(o.affiliate_user_id, v_comm, 'affiliate_commission',
                                   'Referral commission · Order #' || o.order_number, o.id);
    end if;
  end if;
end $$;

-- Marks the order completed (and pays rewards) once every item is delivered.
create or replace function public._finalize_if_done(p_order_id uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.order_items where order_id = p_order_id and fulfillment_status <> 'delivered') then
    return 'processing';
  end if;
  update public.orders set status = 'completed' where id = p_order_id;
  perform public._grant_rewards(p_order_id);
  return 'completed';
end $$;

-- ============================================================================
-- 6. CLIENT-FACING RPCs
-- ============================================================================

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
    'orders_completed', (select count(*) from public.orders where status = 'completed'))
  from public.store_settings s where s.id = 1;
$$;

create or replace function public.public_stock() returns table(variant_id uuid, in_stock boolean)
language sql stable security definer set search_path = public as $$
  select v.id, case when v.delivery_type = 'manual_topup' then true
                    else exists (select 1 from public.digital_keys k where k.variant_id = v.id and not k.is_sold) end
  from public.product_variants v where v.is_active;
$$;

create or replace function public.check_promo_code(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_code text := upper(btrim(coalesce(p_code, ''))); pr public.promo_codes%rowtype; s public.store_settings%rowtype; v_aff uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into s from public.store_settings where id = 1;
  select * into pr from public.promo_codes where code = v_code and is_active;
  if found then
    if pr.max_uses is not null and pr.used_count >= pr.max_uses then return jsonb_build_object('valid', false, 'error', 'PROMO_EXHAUSTED'); end if;
    if pr.affiliate_user_id = auth.uid() then return jsonb_build_object('valid', false, 'error', 'PROMO_OWN_CODE'); end if;
    return jsonb_build_object('valid', true, 'code', pr.code, 'discount_percent', pr.discount_percent);
  end if;
  select id into v_aff from public.profiles where referral_code = v_code;
  if v_aff is null then return jsonb_build_object('valid', false, 'error', 'PROMO_INVALID'); end if;
  if v_aff = auth.uid() then return jsonb_build_object('valid', false, 'error', 'PROMO_OWN_CODE'); end if;
  return jsonb_build_object('valid', true, 'code', v_code, 'discount_percent', s.default_referral_discount_percent);
end $$;

-- Duplicate payment-reference detection. Everyone gets the exact-match boolean;
-- staff / service role also get near-match details.
create or replace function public.payment_reference_flags(p_reference text, p_exclude_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_exact boolean; v_norm text := public._norm_ref(p_reference); v_near jsonb := '[]'::jsonb;
  v_full boolean := (auth.uid() is null or public.is_staff());
begin
  if length(v_norm) < 4 then return jsonb_build_object('exact', false, 'near', '[]'::jsonb); end if;
  select exists (select 1 from public.orders o where lower(btrim(o.payment_reference)) = lower(btrim(p_reference))
                   and o.status <> 'rejected' and o.id is distinct from p_exclude_order)
      or exists (select 1 from public.wallet_transactions w where lower(btrim(w.payment_reference)) = lower(btrim(p_reference))
                   and w.status <> 'rejected')
    into v_exact;
  if v_full then
    select coalesce(jsonb_agg(x), '[]'::jsonb) into v_near from (
      select jsonb_build_object('source', 'order', 'number', o.order_number, 'reference', o.payment_reference, 'status', o.status) as x
      from public.orders o
      where o.payment_reference is not null and o.id is distinct from p_exclude_order
        and lower(btrim(o.payment_reference)) <> lower(btrim(p_reference))
        and o.created_at > now() - interval '180 days'
        and (public._norm_ref(o.payment_reference) = v_norm
             or (length(v_norm) >= 6 and levenshtein(public._norm_ref(o.payment_reference), v_norm) <= 2))
      union all
      select jsonb_build_object('source', 'topup', 'number', null, 'reference', w.payment_reference, 'status', w.status)
      from public.wallet_transactions w
      where w.payment_reference is not null
        and lower(btrim(w.payment_reference)) <> lower(btrim(p_reference))
        and w.created_at > now() - interval '180 days'
        and (public._norm_ref(w.payment_reference) = v_norm
             or (length(v_norm) >= 6 and levenshtein(public._norm_ref(w.payment_reference), v_norm) <= 2))
    ) q;
  end if;
  return jsonb_build_object('exact', v_exact, 'near', v_near);
end $$;

create or replace function public.create_pending_order(p_items jsonb, p_promo_code text, p_payment_method text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; o public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_payment_method not in ('d17','flouci','sobflous','bank') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
  v_id := public._build_order(auth.uid(), p_items, p_promo_code, p_payment_method, 'pending_payment');
  select * into o from public.orders where id = v_id;
  perform public._audit(auth.uid(), 'order.created', 'order', v_id::text,
    jsonb_build_object('order_number', o.order_number, 'total_tnd', o.total_tnd, 'method', p_payment_method));
  return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'total_tnd', o.total_tnd, 'status', o.status);
end $$;

create or replace function public.checkout_cart_with_wallet(p_user_id uuid, p_items jsonb, p_promo_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_balance numeric; v_id uuid; o public.orders%rowtype; v_ticket uuid; v_status text;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then raise exception 'FORBIDDEN'; end if;
  select wallet_balance_tnd into v_balance from public.profiles where id = p_user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;

  v_id := public._build_order(p_user_id, p_items, p_promo_code, 'wallet', 'processing');
  select * into o from public.orders where id = v_id;
  if v_balance < o.total_tnd then raise exception 'INSUFFICIENT_BALANCE'; end if;

  perform public._wallet_apply(p_user_id, -o.total_tnd, 'purchase', 'Order #' || o.order_number, o.id);
  perform public._claim_keys(v_id);
  v_ticket := public._ensure_order_ticket(v_id);
  v_status := public._finalize_if_done(v_id);

  perform public._audit(p_user_id, 'order.paid_wallet', 'order', v_id::text,
    jsonb_build_object('order_number', o.order_number, 'total_tnd', o.total_tnd, 'status', v_status));
  return jsonb_build_object('order_id', v_id, 'order_number', o.order_number, 'status', v_status, 'ticket_id', v_ticket);
end $$;

create or replace function public.submit_payment_proof(p_order_id uuid, p_reference text, p_proof_path text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_ref text := btrim(coalesce(p_reference, ''));
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found or o.user_id <> auth.uid() then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status <> 'pending_payment' or o.payment_method = 'wallet' then raise exception 'ORDER_NOT_PAYABLE'; end if;
  if length(public._norm_ref(v_ref)) < 4 then raise exception 'INVALID_REFERENCE'; end if;
  if p_proof_path is null or p_proof_path not like (auth.uid()::text || '/%') then raise exception 'INVALID_PROOF'; end if;
  if (public.payment_reference_flags(v_ref, o.id)->>'exact')::boolean then raise exception 'DUPLICATE_REFERENCE'; end if;

  update public.orders set payment_reference = v_ref, payment_proof_url = 'storage://payment-receipts/' || p_proof_path,
         payment_submitted_at = now(), status = 'verifying'
   where id = o.id;
  perform public._ensure_order_ticket(o.id);
  perform public._audit(auth.uid(), 'order.payment_submitted', 'order', o.id::text,
    jsonb_build_object('order_number', o.order_number, 'reference', v_ref));
  return jsonb_build_object('status', 'verifying');
exception when unique_violation then
  raise exception 'DUPLICATE_REFERENCE';
end $$;

create or replace function public.request_wallet_topup(p_amount numeric, p_method text, p_reference text, p_proof_path text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ref text := btrim(coalesce(p_reference, ''));
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_amount is null or p_amount < 10 or p_amount > 5000 then raise exception 'INVALID_AMOUNT'; end if;
  if p_method not in ('d17','flouci','sobflous','bank') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
  if length(public._norm_ref(v_ref)) < 4 then raise exception 'INVALID_REFERENCE'; end if;
  if p_proof_path is null or p_proof_path not like (auth.uid()::text || '/%') then raise exception 'INVALID_PROOF'; end if;
  if (public.payment_reference_flags(v_ref, null)->>'exact')::boolean then raise exception 'DUPLICATE_REFERENCE'; end if;
  insert into public.wallet_transactions(user_id, amount_tnd, type, reference, status, proof_url, payment_method, payment_reference)
  values (auth.uid(), round(p_amount, 2), 'topup', 'Top-up via ' || upper(p_method), 'pending',
          'storage://payment-receipts/' || p_proof_path, p_method, v_ref)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.reveal_order_key(p_order_item_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare oi public.order_items%rowtype; o public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into oi from public.order_items where id = p_order_item_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into o from public.orders where id = oi.order_id;
  if o.user_id <> auth.uid() then raise exception 'NOT_FOUND'; end if;
  if oi.fulfillment_status <> 'delivered' or oi.delivered_code is null or o.status in ('rejected','refunded') then
    raise exception 'NOT_DELIVERED';
  end if;
  update public.order_items set revealed_at = coalesce(revealed_at, now()) where id = oi.id;
  perform public._audit(auth.uid(), 'key.revealed', 'order_item', oi.id::text,
    jsonb_build_object('order_number', o.order_number, 'order_id', o.id));
  return oi.delivered_code;
end $$;

create or replace function public.my_referral_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.profiles%rowtype; s public.store_settings%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into p from public.profiles where id = auth.uid();
  select * into s from public.store_settings where id = 1;
  return jsonb_build_object(
    'code', p.referral_code,
    'discount_percent', s.default_referral_discount_percent,
    'commission_percent', s.default_referral_commission_percent,
    'orders_completed', (select count(*) from public.orders where affiliate_user_id = p.id and status = 'completed'),
    'orders_pending', (select count(*) from public.orders where affiliate_user_id = p.id and status in ('verifying','processing')),
    'earned_tnd', coalesce((select sum(amount_tnd) from public.wallet_transactions
                            where user_id = p.id and type = 'affiliate_commission'), 0),
    'recent', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('reference', reference, 'amount_tnd', amount_tnd, 'created_at', created_at) as x
        from public.wallet_transactions where user_id = p.id and type = 'affiliate_commission'
        order by created_at desc limit 20) q), '[]'::jsonb));
end $$;

create or replace function public.mark_ticket_read(p_ticket_id uuid) returns void
language sql security invoker as $$
  insert into public.ticket_reads(ticket_id, user_id, last_read_at) values (p_ticket_id, auth.uid(), now())
  on conflict (ticket_id, user_id) do update set last_read_at = now();
$$;

create or replace function public.ticket_unread() returns table(ticket_id uuid, unread int)
language sql stable security invoker as $$
  select t.id, count(m.id)::int
  from public.tickets t
  left join public.ticket_reads r on r.ticket_id = t.id and r.user_id = auth.uid()
  join public.ticket_messages m on m.ticket_id = t.id
    and m.created_at > coalesce(r.last_read_at, 'epoch'::timestamptz)
    and case when public.is_staff() and t.user_id is distinct from auth.uid()
             then m.sender_type in ('user', 'discord')
             else m.sender_type in ('admin', 'system') end
  where t.status = 'open'
  group by t.id;
$$;

create or replace function public.unlink_discord() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  update public.profiles set discord_id = null, discord_username = null, discord_avatar = null where id = auth.uid();
  perform public._audit(auth.uid(), 'discord.unlinked', 'profile', auth.uid()::text, '{}');
end $$;

-- Service-role only: called by the discord-oauth-callback Edge Function.
create or replace function public.link_discord_account(p_user_id uuid, p_discord_id text, p_username text, p_avatar text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_claimed jsonb;
begin
  if exists (select 1 from public.profiles where discord_id = p_discord_id and id <> p_user_id) then
    raise exception 'DISCORD_ALREADY_LINKED';
  end if;
  update public.profiles set discord_id = p_discord_id, discord_username = p_username, discord_avatar = p_avatar
   where id = p_user_id;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  -- Retroactive claim of tickets opened in Discord before the account was linked
  with c as (
    update public.tickets set user_id = p_user_id
     where discord_user_id = p_discord_id and user_id is null
    returning id, discord_channel_id, status)
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into v_claimed from c;
  perform public._audit(p_user_id, 'discord.linked', 'profile', p_user_id::text,
    jsonb_build_object('discord_id', p_discord_id, 'claimed_tickets', jsonb_array_length(v_claimed)));
  return jsonb_build_object('claimed', v_claimed);
end $$;

-- ============================================================================
-- 7. STAFF / ADMIN RPCs
-- ============================================================================

create or replace function public.admin_fulfill_order(p_order_id uuid, p_manual_deliveries jsonb, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := public._require_staff(p_actor_id);
  o public.orders%rowtype; d jsonb; v_note text; v_keys int; v_status text; v_msg text; v_notes text[] := '{}';
  v_channel text; v_delivered int;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status in ('completed','rejected','refunded') then raise exception 'ORDER_FINAL'; end if;
  if o.status = 'pending_payment' then raise exception 'PAYMENT_NOT_SUBMITTED'; end if;
  if o.status = 'verifying' then update public.orders set status = 'processing' where id = o.id; end if;

  v_keys := public._claim_keys(o.id);

  for d in select * from jsonb_array_elements(coalesce(p_manual_deliveries, '[]'::jsonb)) loop
    v_note := btrim(coalesce(d->>'note', ''));
    continue when v_note = '';
    update public.order_items oi set delivered_code = left(v_note, 2000), fulfillment_status = 'delivered'
     where oi.order_id = o.id and oi.fulfillment_status <> 'delivered'
       and (nullif(d->>'item_id', '') is null or oi.id = (d->>'item_id')::uuid)
       and (oi.variant_id is null or exists (select 1 from public.product_variants v
                                              where v.id = oi.variant_id and v.delivery_type = 'manual_topup'));
    get diagnostics v_delivered = row_count;
    if v_delivered > 0 then v_notes := v_notes || left(v_note, 500); end if;
  end loop;

  v_status := public._finalize_if_done(o.id);
  perform public._ensure_order_ticket(o.id);
  select ticket_id into o.ticket_id from public.orders where id = o.id;

  if o.ticket_id is not null then
    v_msg := '✅ Payment verified for order #' || o.order_number || '.';
    if array_length(v_notes, 1) > 0 then v_msg := v_msg || E'\nDelivery: ' || array_to_string(v_notes, E'\n'); end if;
    if v_keys > 0 then v_msg := v_msg || E'\n' || v_keys || ' key(s) are waiting in your Key Vault (Dashboard → Orders).'; end if;
    if v_status = 'completed' then v_msg := v_msg || E'\nOrder completed. Thank you for shopping with Dinar Pay!';
    else v_msg := v_msg || E'\nYour order is being processed.'; end if;
    insert into public.ticket_messages(ticket_id, sender_type, sender_name, content)
    values (o.ticket_id, 'system', 'Dinar Pay', v_msg);
    select discord_channel_id into v_channel from public.tickets where id = o.ticket_id;
  end if;

  perform public._audit(v_actor, 'order.fulfilled', 'order', o.id::text,
    jsonb_build_object('order_number', o.order_number, 'status', v_status, 'keys_claimed', v_keys,
                       'manual_deliveries', coalesce(array_length(v_notes, 1), 0)));
  return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'status', v_status,
                            'user_id', o.user_id, 'ticket_id', o.ticket_id, 'discord_channel_id', v_channel,
                            'manual_notes', to_jsonb(v_notes));
end $$;

create or replace function public.admin_reject_order(p_order_id uuid, p_reason text, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(p_actor_id); o public.orders%rowtype; v_reason text := left(coalesce(nullif(btrim(p_reason), ''), 'Payment could not be verified'), 300);
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status not in ('pending_payment','verifying') then raise exception 'ORDER_FINAL'; end if;
  update public.orders set status = 'rejected', reject_reason = v_reason where id = o.id;
  if o.promo_code_id is not null then
    update public.promo_codes set used_count = greatest(used_count - 1, 0) where id = o.promo_code_id;
  end if;
  if o.ticket_id is not null then
    insert into public.ticket_messages(ticket_id, sender_type, sender_name, content)
    values (o.ticket_id, 'system', 'Dinar Pay', '❌ Order #' || o.order_number || ' was rejected: ' || v_reason);
  end if;
  perform public._audit(v_actor, 'order.rejected', 'order', o.id::text,
    jsonb_build_object('order_number', o.order_number, 'reason', v_reason));
  return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'status', 'rejected');
end $$;

create or replace function public.admin_refund_order(p_order_id uuid, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(p_actor_id, true); o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status <> 'processing' then raise exception 'ORDER_NOT_REFUNDABLE'; end if;
  if exists (select 1 from public.order_items where order_id = o.id and fulfillment_status = 'delivered') then
    raise exception 'ORDER_NOT_REFUNDABLE';
  end if;
  perform public._wallet_apply(o.user_id, o.total_tnd, 'refund', 'Refund · Order #' || o.order_number, o.id);
  update public.orders set status = 'refunded' where id = o.id;
  if o.promo_code_id is not null then
    update public.promo_codes set used_count = greatest(used_count - 1, 0) where id = o.promo_code_id;
  end if;
  if o.ticket_id is not null then
    insert into public.ticket_messages(ticket_id, sender_type, sender_name, content)
    values (o.ticket_id, 'system', 'Dinar Pay', '↩️ Order #' || o.order_number || ' was refunded to your site wallet.');
  end if;
  perform public._audit(v_actor, 'order.refunded', 'order', o.id::text,
    jsonb_build_object('order_number', o.order_number, 'amount_tnd', o.total_tnd));
  return jsonb_build_object('order_id', o.id, 'status', 'refunded');
end $$;

create or replace function public.admin_review_topup(p_tx_id uuid, p_approve boolean, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(p_actor_id); w public.wallet_transactions%rowtype;
begin
  select * into w from public.wallet_transactions where id = p_tx_id and type = 'topup' for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  if w.status <> 'pending' then raise exception 'TOPUP_ALREADY_REVIEWED'; end if;
  if p_approve then
    update public.profiles set wallet_balance_tnd = wallet_balance_tnd + w.amount_tnd where id = w.user_id;
    update public.wallet_transactions set status = 'completed' where id = w.id;
  else
    update public.wallet_transactions set status = 'rejected' where id = w.id;
  end if;
  perform public._audit(v_actor, case when p_approve then 'topup.approved' else 'topup.rejected' end,
    'wallet_transaction', w.id::text, jsonb_build_object('user_id', w.user_id, 'amount_tnd', w.amount_tnd));
  return jsonb_build_object('tx_id', w.id, 'status', case when p_approve then 'completed' else 'rejected' end,
                            'amount_tnd', w.amount_tnd, 'user_id', w.user_id);
end $$;

create or replace function public.admin_import_keys(p_variant_id uuid, p_codes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null, true); v_clean text[]; v_inserted int;
begin
  if not exists (select 1 from public.product_variants where id = p_variant_id and delivery_type = 'instant_key') then
    raise exception 'VARIANT_NOT_INSTANT';
  end if;
  select coalesce(array_agg(distinct btrim(c)), '{}') into v_clean
    from unnest(p_codes) c where btrim(c) <> '' and length(btrim(c)) <= 500;
  with ins as (
    insert into public.digital_keys(variant_id, code_value)
    select p_variant_id, c from unnest(v_clean) c
    on conflict (variant_id, code_value) do nothing returning 1)
  select count(*) into v_inserted from ins;
  perform public._audit(v_actor, 'keys.imported', 'product_variant', p_variant_id::text,
    jsonb_build_object('submitted', coalesce(array_length(v_clean, 1), 0), 'inserted', v_inserted));
  return jsonb_build_object('submitted', coalesce(array_length(v_clean, 1), 0), 'inserted', v_inserted,
                            'duplicates', coalesce(array_length(v_clean, 1), 0) - v_inserted);
end $$;

create or replace function public.inventory_stock() returns table(variant_id uuid, available bigint, sold bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_staff(null);
  return query select v.id,
    count(k.id) filter (where not k.is_sold), count(k.id) filter (where k.is_sold)
  from public.product_variants v left join public.digital_keys k on k.variant_id = v.id
  group by v.id;
end $$;

create or replace function public.recalculate_dynamic_prices() returns int
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null, true); n int;
begin
  update public.product_variants set supplier_cost_usd = supplier_cost_usd where use_dynamic_rate;
  get diagnostics n = row_count;
  perform public._audit(v_actor, 'pricing.recalculated', 'product_variant', null, jsonb_build_object('variants', n));
  return n;
end $$;

create or replace function public.admin_set_role(p_email text, p_role text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null, true); v_id uuid;
begin
  if p_role not in ('user','staff','admin') then raise exception 'INVALID_ROLE'; end if;
  select id into v_id from public.profiles where lower(email) = lower(btrim(p_email));
  if v_id is null then raise exception 'USER_NOT_FOUND'; end if;
  if v_id = v_actor and p_role <> 'admin' then raise exception 'CANNOT_DEMOTE_SELF'; end if;
  update public.profiles set role = p_role where id = v_id;   -- audited by trigger
  return jsonb_build_object('user_id', v_id, 'role', p_role);
end $$;

create or replace function public.admin_dashboard_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_days int := least(greatest(coalesce(p_days, 30), 1), 365); v_since timestamptz; v_series jsonb; v_kpi jsonb;
begin
  perform public._require_staff(null);
  v_since := (date_trunc('day', now() at time zone 'Africa/Tunis') - make_interval(days => v_days - 1)) at time zone 'Africa/Tunis';
  select jsonb_agg(jsonb_build_object('day', to_char(d, 'YYYY-MM-DD'), 'revenue', coalesce(a.rev, 0),
                                      'profit', coalesce(a.prof, 0), 'orders', coalesce(a.cnt, 0)) order by d)
    into v_series
  from generate_series((v_since at time zone 'Africa/Tunis')::date, (now() at time zone 'Africa/Tunis')::date, '1 day') d
  left join (
    select (created_at at time zone 'Africa/Tunis')::date as day, sum(total_tnd) rev, sum(profit_tnd) prof, count(*) cnt
    from public.orders where status = 'completed' and created_at >= v_since group by 1) a on a.day = d::date;

  select jsonb_build_object(
    'revenue_tnd', coalesce(sum(total_tnd) filter (where status = 'completed'), 0),
    'profit_tnd', coalesce(sum(profit_tnd) filter (where status = 'completed'), 0),
    'orders_completed', count(*) filter (where status = 'completed'),
    'orders_created', count(*),
    'avg_order_tnd', coalesce(round(avg(total_tnd) filter (where status = 'completed'), 2), 0),
    'verifying', (select count(*) from public.orders where status = 'verifying'),
    'processing', (select count(*) from public.orders where status = 'processing'),
    'pending_topups', (select count(*) from public.wallet_transactions where type = 'topup' and status = 'pending'),
    'open_tickets', (select count(*) from public.tickets where status = 'open'),
    'new_users', (select count(*) from public.profiles where created_at >= v_since),
    'wallet_liability_tnd', (select coalesce(sum(wallet_balance_tnd), 0) from public.profiles),
    'sla_minutes', (select round(avg(extract(epoch from (fm.first_reply - t.created_at)) / 60)::numeric, 1)
                    from public.tickets t
                    join lateral (select min(m.created_at) first_reply from public.ticket_messages m
                                  where m.ticket_id = t.id and m.sender_type = 'admin') fm on fm.first_reply is not null
                    where t.created_at >= v_since))
    into v_kpi
  from public.orders where created_at >= v_since;

  return jsonb_build_object('kpi', v_kpi, 'series', coalesce(v_series, '[]'::jsonb), 'days', v_days);
end $$;

-- ============================================================================
-- 8. ROW LEVEL SECURITY
-- ============================================================================
alter table public.store_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.digital_keys enable row level security;       -- NO policies: RPC-only
alter table public.promo_codes enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_reads enable row level security;
alter table public.audit_logs enable row level security;
alter table public.internal_config enable row level security;     -- NO policies: service role only

create policy settings_read on public.store_settings for select to authenticated using (true);
create policy settings_admin_write on public.store_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profiles_read_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_read_staff on public.profiles for select to authenticated using (public.is_staff());
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy products_read on public.products for select to anon, authenticated using (is_active or public.is_staff());
create policy products_admin on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy variants_read on public.product_variants for select to anon, authenticated using (is_active or public.is_staff());
create policy variants_admin on public.product_variants for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy promo_admin on public.promo_codes for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy orders_read on public.orders for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy order_items_read on public.order_items for select to authenticated using (
  public.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));

create policy wallet_read on public.wallet_transactions for select to authenticated using (user_id = auth.uid() or public.is_staff());

create policy tickets_read on public.tickets for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy tickets_insert on public.tickets for insert to authenticated with check (
  user_id = auth.uid() and discord_channel_id is null and status = 'open' and transcript_url is null
  and (select count(*) from public.tickets t where t.user_id = auth.uid() and t.status = 'open') < 10);

create policy msgs_read on public.ticket_messages for select to authenticated using (
  exists (select 1 from public.tickets t where t.id = ticket_id and (t.user_id = auth.uid() or public.is_staff())));
create policy msgs_insert on public.ticket_messages for insert to authenticated with check (
  exists (select 1 from public.tickets t where t.id = ticket_id and t.status = 'open'
          and (t.user_id = auth.uid() or public.is_staff())));

create policy reads_own on public.ticket_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy audit_admin_read on public.audit_logs for select to authenticated using (public.is_admin());

-- ============================================================================
-- 9. GRANTS (deny-by-default, then allow precisely)
-- ============================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.products, public.product_variants to anon;
grant select on public.store_settings, public.products, public.product_variants, public.orders,
                public.wallet_transactions, public.tickets, public.ticket_messages, public.ticket_reads,
                public.audit_logs to authenticated;
grant select (id, email, username, discord_id, discord_username, discord_avatar, wallet_balance_tnd, total_spent_tnd,
              vip_tier, referral_code, referred_by, role, created_at) on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;
-- order_items: delivered_code is NOT selectable; keys are only released by reveal_order_key()
grant select (id, order_id, variant_id, custom_payload, quantity, unit_price_tnd, target_account_info,
              fulfillment_status, revealed_at) on public.order_items to authenticated;
grant update on public.store_settings to authenticated;
grant insert, update, delete on public.products, public.product_variants to authenticated;
grant select, insert, update, delete on public.promo_codes to authenticated;
grant insert on public.tickets to authenticated;
grant usage on sequence public.tickets_ticket_number_seq to authenticated;
grant insert on public.ticket_messages to authenticated;
grant insert, update on public.ticket_reads to authenticated;

grant execute on function public.is_staff(), public.is_admin(), public.public_store_info(), public.public_stock() to anon, authenticated;
grant execute on function
  public.check_promo_code(text), public.payment_reference_flags(text, uuid), public.create_pending_order(jsonb, text, text),
  public.checkout_cart_with_wallet(uuid, jsonb, text), public.submit_payment_proof(uuid, text, text),
  public.request_wallet_topup(numeric, text, text, text), public.reveal_order_key(uuid), public.my_referral_stats(),
  public.mark_ticket_read(uuid), public.ticket_unread(), public.unlink_discord(),
  public.admin_fulfill_order(uuid, jsonb, uuid), public.admin_reject_order(uuid, text, uuid),
  public.admin_refund_order(uuid, uuid), public.admin_review_topup(uuid, boolean, uuid),
  public.admin_import_keys(uuid, text[]), public.inventory_stock(), public.recalculate_dynamic_prices(),
  public.admin_set_role(text, text), public.admin_dashboard_stats(int)
  to authenticated;
-- link_discord_account / _internal helpers: service_role only
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ============================================================================
-- 10. STORAGE BUCKETS & POLICIES
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('payment-receipts', 'payment-receipts', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('ticket-attachments', 'ticket-attachments', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif']),
  ('ticket-transcripts', 'ticket-transcripts', false, 10485760, array['application/json','text/html'])
on conflict (id) do nothing;

create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

create policy attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-attachments' and exists (
    select 1 from public.tickets t where t.id::text = (storage.foldername(name))[1]
      and (t.user_id = auth.uid() or public.is_staff())));
create policy attachments_read on storage.objects for select to authenticated
  using (bucket_id = 'ticket-attachments' and exists (
    select 1 from public.tickets t where t.id::text = (storage.foldername(name))[1]
      and (t.user_id = auth.uid() or public.is_staff())));

create policy transcripts_read on storage.objects for select to authenticated
  using (bucket_id = 'ticket-transcripts' and exists (
    select 1 from public.tickets t where t.id::text = (storage.foldername(name))[1]
      and (t.user_id = auth.uid() or public.is_staff())));

-- ============================================================================
-- 11. REALTIME
-- ============================================================================
do $$ begin
  alter publication supabase_realtime add table public.ticket_messages, public.tickets, public.orders,
    public.wallet_transactions, public.profiles;
exception when others then
  raise notice 'Realtime publication not updated: %', sqlerrm;
end $$;

-- ============================================================================
-- 12. SEED DATA — 6 flagship products with realistic TND variants
-- ============================================================================
insert into public.products (title, slug, description, category, game_tag, input_schema) values
 ('Valorant Points', 'valorant-points',
  'Top up VP directly to your Riot account. Choose your region, enter your Riot ID and we deliver in minutes.',
  'Games', 'valorant', '{"requires_riot_id": true, "regions": ["EUW","MENA","TR","NA"]}'),
 ('League of Legends RP', 'league-of-legends-rp',
  'Riot Points for skins, champions and the Hextech store, delivered straight to your summoner.',
  'Games', 'lol', '{"requires_riot_id": true, "regions": ["EUW","MENA","TR","NA"]}'),
 ('Steam Wallet Cards', 'steam-wallet-cards',
  'Digital Steam gift codes delivered instantly to your Key Vault. Redeem on store.steampowered.com.',
  'Gift Cards', 'steam', '{"requires_riot_id": false, "regions": ["Global","USD","EUR","TR"], "optional_email": true, "optional_profile_link": true}'),
 ('Discord Nitro', 'discord-nitro',
  'Nitro gift links for HD streaming, bigger uploads, custom emoji and server boosts.',
  'Subscriptions', 'discord', '{"requires_riot_id": false, "regions": ["Global","USD","EUR","TR"], "optional_email": true, "optional_profile_link": true}'),
 ('PlayStation Network Cards', 'psn-cards',
  'PSN wallet codes for games, add-ons and PS Plus. Instant delivery.',
  'Gift Cards', 'psn', '{"requires_riot_id": false, "regions": ["Global","USD","EUR","TR"], "optional_email": true, "optional_profile_link": true}'),
 ('Virtual USD Top-Up', 'virtual-usd-topup',
  'Fixed USD amounts for any platform, priced live from the USD→TND rate. Need a custom amount? Use the Custom USD calculator.',
  'Virtual USD', 'usd', '{"requires_riot_id": false, "regions": [], "requires_target": true}');

insert into public.product_variants (product_id, name, price_tnd, supplier_cost_usd, use_dynamic_rate, delivery_type)
select p.id, v.name, v.price, v.cost, v.dyn, v.dt
from public.products p
join (values
  ('valorant-points', '475 VP',   19.90,  4.20, false, 'manual_topup'),
  ('valorant-points', '1,000 VP', 36.00,  8.50, false, 'manual_topup'),
  ('valorant-points', '2,050 VP', 69.00, 17.00, false, 'manual_topup'),
  ('valorant-points', '3,650 VP', 119.00, 30.00, false, 'manual_topup'),
  ('valorant-points', '5,350 VP', 169.00, 43.00, false, 'manual_topup'),
  ('league-of-legends-rp', '575 RP',   19.90,  4.20, false, 'manual_topup'),
  ('league-of-legends-rp', '1,380 RP', 36.00,  8.50, false, 'manual_topup'),
  ('league-of-legends-rp', '2,800 RP', 69.00, 17.00, false, 'manual_topup'),
  ('league-of-legends-rp', '5,000 RP', 119.00, 29.50, false, 'manual_topup'),
  ('steam-wallet-cards', 'Steam $5',   18.90,  4.80, false, 'instant_key'),
  ('steam-wallet-cards', 'Steam $10',  36.00,  9.60, false, 'instant_key'),
  ('steam-wallet-cards', 'Steam $20',  71.00, 19.20, false, 'instant_key'),
  ('steam-wallet-cards', 'Steam $50', 175.00, 48.00, false, 'instant_key'),
  ('discord-nitro', 'Nitro Basic · 1 Month', 10.90,  2.50, false, 'instant_key'),
  ('discord-nitro', 'Nitro · 1 Month',       34.00,  8.60, false, 'instant_key'),
  ('discord-nitro', 'Nitro · 1 Year',       319.00, 85.00, false, 'instant_key'),
  ('psn-cards', 'PSN $10',  36.00,  9.60, false, 'instant_key'),
  ('psn-cards', 'PSN $25',  89.00, 24.00, false, 'instant_key'),
  ('psn-cards', 'PSN $50', 175.00, 48.00, false, 'instant_key'),
  ('virtual-usd-topup', '$5 Virtual USD',   0,  5.00, true, 'manual_topup'),
  ('virtual-usd-topup', '$10 Virtual USD',  0, 10.00, true, 'manual_topup'),
  ('virtual-usd-topup', '$25 Virtual USD',  0, 25.00, true, 'manual_topup'),
  ('virtual-usd-topup', '$50 Virtual USD',  0, 50.00, true, 'manual_topup')
) as v(slug, name, price, cost, dyn, dt) on v.slug = p.slug;

-- ============================================================================
-- POST-DEPLOY (run manually, once):
--   1. firaslajmi0@gmail.com becomes admin automatically when that account signs up
--      (keep email confirmation ON in Supabase Auth). To add another admin:
--        update public.profiles set role = 'admin' where email = 'other@example.com';
--   2. Wire the Discord bridge (replace values):
--        insert into public.internal_config(key, value) values
--          ('bridge_url', 'https://<project-ref>.supabase.co/functions/v1/discord-ticket-bridge'),
--          ('internal_webhook_secret', '<same value as INTERNAL_WEBHOOK_SECRET>');
-- ============================================================================
