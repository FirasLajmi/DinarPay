-- ============================================================================
-- 006 · Manage the Discord bot from the admin panel
-- Run AFTER 001-005. Safe to run twice.
-- ============================================================================
create table if not exists public.discord_config (
  id int primary key default 1 check (id = 1),
  welcome_channel_id text,
  welcome_message text,
  auto_role_id text,
  customer_role_id text,
  vip_role_iron text,
  vip_role_gold text,
  vip_role_ascendant text,
  vip_role_radiant text,
  updated_at timestamptz not null default now()
);
insert into public.discord_config(id) values (1) on conflict do nothing;

alter table public.discord_config enable row level security;
drop policy if exists discord_config_admin on public.discord_config;
create policy discord_config_admin on public.discord_config for all
  using (public.is_admin()) with check (public.is_admin());
grant select, update on public.discord_config to authenticated;
grant all on public.discord_config to service_role;
