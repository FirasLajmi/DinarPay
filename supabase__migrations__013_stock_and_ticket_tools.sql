-- 013 · Reseller stock (units, low-stock, supplier out) + full ticket tools (edit, priority, assign, notes, canned replies, Custom Help)
-- Run AFTER 001-012. Safe to run twice.

-- ============================== STOCK ==========================================
-- stock_count: units you can still sell for MANUAL top-up variants. NULL = no limit (as before).
-- Instant-key variants always use the number of unsold keys.
alter table public.product_variants
  add column if not exists stock_count int check (stock_count is null or stock_count >= 0),
  add column if not exists low_stock_at int not null default 2 check (low_stock_at >= 0),
  add column if not exists supplier_out boolean not null default false,
  -- Live supplier check: paste the supplier's product page link; the server reads "In stock" / price from it every few minutes.
  add column if not exists supplier_url text check (supplier_url is null or supplier_url ~* '^https://[^ ]+$'),
  add column if not exists supplier_in_stock boolean,          -- NULL = not checked yet or unknown
  add column if not exists supplier_price_usd numeric(12,2),
  add column if not exists supplier_checked_at timestamptz,
  add column if not exists supplier_note text;

-- One place that answers "how many are left?" for the website, the bot and the admin panel.
create or replace function public.variant_stock_levels()
returns table(variant_id uuid, units int, in_stock boolean, low boolean)
language sql stable security definer set search_path = public as $$
  select v.id, u.n,
         (not v.supplier_out) and coalesce(v.supplier_in_stock, true) and (u.n is null or u.n > 0),
         (not v.supplier_out) and coalesce(v.supplier_in_stock, true) and u.n is not null and u.n > 0 and u.n <= v.low_stock_at
  from public.product_variants v
  cross join lateral (select case when v.delivery_type = 'instant_key'
        then (select count(*)::int from public.digital_keys k where k.variant_id = v.id and not k.is_sold)
        else v.stock_count end as n) u
  where v.is_active;
$$;

create or replace function public.public_stock() returns table(variant_id uuid, in_stock boolean)
language sql stable security definer set search_path = public as $$
  select s.variant_id, s.in_stock from public.variant_stock_levels() s;
$$;

grant execute on function public.variant_stock_levels(), public.public_stock() to anon, authenticated, service_role;

-- Every order line takes its units from stock; no stock = the order is refused.
create or replace function public._reserve_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.product_variants%rowtype;
begin
  if new.variant_id is null then return new; end if;
  select * into v from public.product_variants where id = new.variant_id for update;
  if not found then return new; end if;
  if v.supplier_out or v.supplier_in_stock = false then raise exception 'OUT_OF_STOCK'; end if;
  if v.delivery_type = 'manual_topup' and v.stock_count is not null then
    if v.stock_count < new.quantity then raise exception 'OUT_OF_STOCK'; end if;
    update public.product_variants set stock_count = stock_count - new.quantity where id = v.id;
  end if;
  return new;
end $$;

drop trigger if exists order_items_reserve_stock on public.order_items;
create trigger order_items_reserve_stock before insert on public.order_items
  for each row execute function public._reserve_stock();

-- Rejected or refunded orders give their units back.
create or replace function public._restock_on_reject() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('rejected', 'refunded') and old.status not in ('rejected', 'refunded') then
    update public.product_variants v set stock_count = v.stock_count + q.qty
      from (select variant_id, sum(quantity)::int as qty from public.order_items where order_id = new.id and variant_id is not null group by variant_id) q
     where v.id = q.variant_id and v.delivery_type = 'manual_topup' and v.stock_count is not null;
  end if;
  return new;
end $$;

drop trigger if exists orders_restock on public.orders;
create trigger orders_restock after update of status on public.orders
  for each row execute function public._restock_on_reject();

-- Quick actions for the admin panel: add or set units, switch "supplier out" on or off.
create or replace function public.admin_set_stock(p_variant_id uuid, p_mode text, p_amount int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null); v public.product_variants%rowtype;
begin
  select * into v from public.product_variants where id = p_variant_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_mode = 'add' then
    if p_amount is null or p_amount = 0 then raise exception 'INVALID_AMOUNT'; end if;
    update public.product_variants set stock_count = greatest(0, coalesce(stock_count, 0) + p_amount) where id = v.id;
  elsif p_mode = 'set' then
    if p_amount is not null and p_amount < 0 then raise exception 'INVALID_AMOUNT'; end if;
    update public.product_variants set stock_count = p_amount where id = v.id;      -- NULL = no limit
  elsif p_mode = 'supplier_out' then
    update public.product_variants set supplier_out = true where id = v.id;
  elsif p_mode = 'supplier_in' then
    update public.product_variants set supplier_out = false where id = v.id;
  else raise exception 'INVALID_MODE'; end if;
  perform public._audit(v_actor, 'stock.' || p_mode, 'variant', p_variant_id::text, jsonb_build_object('amount', p_amount));
  return (select to_jsonb(x) from (select stock_count, supplier_out, low_stock_at from public.product_variants where id = v.id) x);
end $$;
grant execute on function public.admin_set_stock(uuid, text, int) to authenticated;

-- Remember what each Discord product card showed, so the bot only edits a card when stock really changed.
alter table public.discord_posts add column if not exists stock_state jsonb;

-- ============================== TICKETS ========================================
alter table public.tickets drop constraint if exists tickets_category_check;
alter table public.tickets add constraint tickets_category_check
  check (category in ('order', 'custom_usd', 'general', 'custom_help'));

alter table public.tickets
  add column if not exists priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  add column if not exists assigned_to uuid references public.profiles(id) on delete set null;

-- Private staff notes live in their own table so customers can never read them.
create table if not exists public.ticket_notes (
  ticket_id uuid primary key references public.tickets(id) on delete cascade,
  notes text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.ticket_notes enable row level security;
drop policy if exists ticket_notes_staff on public.ticket_notes;
create policy ticket_notes_staff on public.ticket_notes for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.ticket_notes to authenticated;

-- Canned replies for the support desk.
create table if not exists public.canned_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 2000),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.canned_replies enable row level security;
drop policy if exists canned_replies_staff on public.canned_replies;
create policy canned_replies_staff on public.canned_replies for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.canned_replies to authenticated;

insert into public.canned_replies(title, body, sort_order)
select * from (values
  ('Payment received', 'We received your payment screenshot and are checking it now. It usually takes a few minutes.', 1),
  ('Order delivered', 'Your order is delivered. Please check your account and tell us if anything is missing.', 2),
  ('Need more details', 'Please send us your exact account details (Riot ID / email / region) so we can complete your order.', 3),
  ('Out of stock', 'Sorry, this item is out of stock right now. We can refund you or deliver it as soon as it is back.', 4)
) as t(title, body, sort_order)
where not exists (select 1 from public.canned_replies);

-- Staff edit any ticket.
create or replace function public.admin_update_ticket(p_ticket_id uuid, p_subject text, p_category text, p_priority text, p_assigned_to uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null);
begin
  if btrim(coalesce(p_subject, '')) = '' or char_length(p_subject) > 200 then raise exception 'INVALID_SUBJECT'; end if;
  if p_category not in ('order', 'custom_usd', 'general', 'custom_help') then raise exception 'INVALID_CATEGORY'; end if;
  if p_priority not in ('low', 'normal', 'high', 'urgent') then raise exception 'INVALID_PRIORITY'; end if;
  update public.tickets set subject = btrim(p_subject), category = p_category, priority = p_priority, assigned_to = p_assigned_to
   where id = p_ticket_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform public._audit(v_actor, 'ticket.update', 'ticket', p_ticket_id::text,
    jsonb_build_object('subject', p_subject, 'category', p_category, 'priority', p_priority));
end $$;

create or replace function public.admin_save_ticket_notes(p_ticket_id uuid, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null);
begin
  insert into public.ticket_notes(ticket_id, notes, updated_by, updated_at) values (p_ticket_id, left(coalesce(p_notes, ''), 4000), v_actor, now())
  on conflict (ticket_id) do update set notes = excluded.notes, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Only CLOSED tickets can be deleted (close them first so the Discord channel and transcript are handled).
create or replace function public.admin_delete_ticket(p_ticket_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_actor uuid := public._require_staff(null, true); t public.tickets%rowtype;
begin
  select * into t from public.tickets where id = p_ticket_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if t.status <> 'closed' then raise exception 'TICKET_NOT_CLOSED'; end if;
  perform public._audit(v_actor, 'ticket.delete', 'ticket', p_ticket_id::text, jsonb_build_object('number', t.ticket_number, 'subject', t.subject));
  delete from public.tickets where id = p_ticket_id;
end $$;

grant execute on function public.admin_update_ticket(uuid, text, text, text, uuid),
  public.admin_save_ticket_notes(uuid, text), public.admin_delete_ticket(uuid) to authenticated;

-- A "Custom Help" button for the Discord ticket panel (only if you have not changed the buttons to something else).
update public.discord_config
   set ticket_categories = ticket_categories || jsonb_build_array(jsonb_build_object(
       'key', 'custom_help', 'label', '🛠️ Custom Help', 'subject', 'Custom help request', 'kind', 'custom_help', 'enabled', true))
 where id = 1
   and ticket_categories is not null
   and jsonb_typeof(ticket_categories) = 'array'
   and jsonb_array_length(ticket_categories) < 5
   and not exists (select 1 from jsonb_array_elements(ticket_categories) e where e->>'key' = 'custom_help');
