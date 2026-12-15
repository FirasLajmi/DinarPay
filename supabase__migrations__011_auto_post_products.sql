-- 011 · Auto-post new website products to Discord (switch in Admin → Discord → Build my shop)
-- Run AFTER 001-010. Safe to run twice.
alter table public.discord_config add column if not exists auto_post_products boolean not null default false;
