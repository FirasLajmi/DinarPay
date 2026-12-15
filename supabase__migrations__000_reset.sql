-- Dinar Pay: wipes ONLY what 001_init.sql creates, so you can run 001_init.sql again from scratch.
-- WARNING: deletes all Dinar Pay data (products, orders, tickets, profiles rows). Auth users are kept.
drop trigger if exists on_auth_user_created on auth.users;

drop policy if exists receipts_insert on storage.objects;
drop policy if exists receipts_read on storage.objects;
drop policy if exists attachments_insert on storage.objects;
drop policy if exists attachments_read on storage.objects;
drop policy if exists transcripts_read on storage.objects;

drop table if exists public.ticket_reads, public.ticket_messages, public.audit_logs, public.internal_config,
  public.wallet_transactions, public.digital_keys, public.order_items, public.orders, public.tickets,
  public.promo_codes, public.product_variants, public.products, public.profiles, public.store_settings cascade;

do $$ declare r record; begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    execute 'drop function if exists ' || r.f || ' cascade';
  end loop;
end $$;
