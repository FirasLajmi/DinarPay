-- 009 · Pick the ticket category, order/log channels and Staff role from Admin → Discord
-- Run AFTER 001-008. Safe to run twice.
alter table public.discord_config add column if not exists tickets_category_id text;
alter table public.discord_config add column if not exists admin_orders_channel_id text;
alter table public.discord_config add column if not exists ticket_logs_channel_id text;
alter table public.discord_config add column if not exists staff_role_id text;
