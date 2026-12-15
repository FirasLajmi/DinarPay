-- 012 · Switch: show or hide tickets and live chat on the website (Admin → Settings → Storefront)
-- Default is HIDDEN. Tickets still work in Discord and by direct link. Run AFTER 001-011. Safe to run twice.
alter table public.store_settings add column if not exists show_tickets boolean not null default false;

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
    'facebook', s.facebook,
    'show_tickets', s.show_tickets)
  from public.store_settings s where s.id = 1;
$$;
