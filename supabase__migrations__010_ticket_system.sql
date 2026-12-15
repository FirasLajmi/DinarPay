-- 010 · Ticket system + activity log settings, editable in Admin → Discord
-- Run AFTER 001-009. Safe to run twice.
alter table public.discord_config add column if not exists tickets_enabled boolean not null default true;
alter table public.discord_config add column if not exists max_open_tickets int not null default 3 check (max_open_tickets between 1 and 20);
alter table public.discord_config add column if not exists ticket_welcome_message text;
alter table public.discord_config add column if not exists panel_title text;
alter table public.discord_config add column if not exists panel_description text;
alter table public.discord_config add column if not exists ticket_categories jsonb not null default '[
  {"key":"order","label":"🛒 Order Support","subject":"Order support","kind":"order","enabled":true},
  {"key":"usd","label":"💵 Custom USD","subject":"Custom USD request","kind":"custom_usd","enabled":true},
  {"key":"general","label":"❓ General Help","subject":"General help","kind":"general","enabled":true}
]'::jsonb;
alter table public.discord_config add column if not exists log_channel_id text;
alter table public.discord_config add column if not exists log_events jsonb not null default '{"tickets":true,"orders":true,"admin":true}'::jsonb;
