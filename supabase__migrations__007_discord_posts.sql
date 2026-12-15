-- ============================================================================
-- 007 · Remember the messages posted from Admin → Discord (so they can be refreshed or deleted)
-- Run AFTER 001-006. Safe to run twice.
-- ============================================================================
create table if not exists public.discord_posts (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null,
  message_id text not null,
  kind text not null check (kind in ('announce','product','ticket_panel','role_panel')),
  title text,
  product_id uuid references public.products(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists discord_posts_created_idx on public.discord_posts(created_at desc);

alter table public.discord_posts enable row level security;
drop policy if exists discord_posts_admin on public.discord_posts;
create policy discord_posts_admin on public.discord_posts for select using (public.is_admin());
grant select on public.discord_posts to authenticated;
grant all on public.discord_posts to service_role;
