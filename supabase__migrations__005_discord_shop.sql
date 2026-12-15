-- ============================================================================
-- 005 · Discord shop (Buy button in Discord -> order + ticket)
-- Run AFTER 001-004. Safe to run twice. Called only by the bot-webhook-receiver
-- Edge Function (service_role). Customers can never call these.
-- ============================================================================

-- Place an order for a customer identified by their linked Discord id.
create or replace function public.discord_place_order(p_discord_id text, p_variant_id uuid, p_target jsonb,
                                                      p_method text, p_promo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid; v_items jsonb; v_id uuid; o public.orders%rowtype; v_ticket uuid; s public.store_settings%rowtype;
  v_dest text; v_res jsonb;
begin
  select id into v_user from public.profiles where discord_id = p_discord_id;
  if v_user is null then raise exception 'NOT_LINKED'; end if;
  if p_method not in ('wallet','d17','flouci','sobflous','bank') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
  v_items := jsonb_build_array(jsonb_build_object('variant_id', p_variant_id, 'quantity', 1, 'target', coalesce(p_target, '{}'::jsonb)));
  select * into s from public.store_settings where id = 1;

  if p_method = 'wallet' then
    v_res := public.checkout_cart_with_wallet(v_user, v_items, nullif(btrim(p_promo), ''));
    v_id := (v_res->>'order_id')::uuid;
  else
    v_id := public._build_order(v_user, v_items, nullif(btrim(p_promo), ''), p_method, 'pending_payment');
    perform public._audit(v_user, 'order.created', 'order', v_id::text,
      jsonb_build_object('source', 'discord', 'method', p_method));
  end if;

  select * into o from public.orders where id = v_id;
  v_ticket := o.ticket_id;

  -- Every Discord order gets a ticket channel (the website bridge creates the channel).
  if v_ticket is null then
    insert into public.tickets(user_id, order_id, subject, category)
    values (v_user, o.id, 'Order #' || o.order_number, 'order') returning id into v_ticket;
    update public.orders set ticket_id = v_ticket where id = o.id;
    insert into public.ticket_messages(ticket_id, sender_type, sender_name, content)
    values (v_ticket, 'system', 'Dinar Pay',
      case when p_method = 'wallet'
           then 'Order #' || o.order_number || ' was paid with your wallet. Your item is on its way.'
           else 'Order #' || o.order_number || ' created. Pay ' || to_char(o.total_tnd, 'FM999990.00') || ' TND, then upload your payment screenshot here.' end);
  end if;

  v_dest := case p_method when 'd17' then s.d17_number when 'flouci' then s.flouci_id
                          when 'sobflous' then s.sobflous_id when 'bank' then s.bank_rib else null end;
  return jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'total_tnd', o.total_tnd,
    'status', o.status, 'ticket_id', v_ticket, 'method', p_method, 'destination', v_dest);
end $$;

-- Attach a payment screenshot + reference to a pending order (same rules as the website).
create or replace function public.discord_submit_proof(p_discord_id text, p_order_id uuid, p_reference text, p_proof_path text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_user uuid; v_ref text := btrim(coalesce(p_reference, ''));
begin
  select id into v_user from public.profiles where discord_id = p_discord_id;
  if v_user is null then raise exception 'NOT_LINKED'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found or o.user_id <> v_user then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status <> 'pending_payment' or o.payment_method = 'wallet' then raise exception 'ORDER_NOT_PAYABLE'; end if;
  if length(public._norm_ref(v_ref)) < 4 then raise exception 'INVALID_REFERENCE'; end if;
  if p_proof_path is null or p_proof_path not like (v_user::text || '/%') then raise exception 'INVALID_PROOF'; end if;
  if (public.payment_reference_flags(v_ref, o.id)->>'exact')::boolean then raise exception 'DUPLICATE_REFERENCE'; end if;

  update public.orders set payment_reference = v_ref, payment_proof_url = 'storage://payment-receipts/' || p_proof_path,
         payment_submitted_at = now(), status = 'verifying'
   where id = o.id;
  perform public._audit(v_user, 'order.payment_submitted', 'order', o.id::text,
    jsonb_build_object('order_number', o.order_number, 'reference', v_ref, 'source', 'discord'));
  return jsonb_build_object('status', 'verifying', 'order_number', o.order_number);
exception when unique_violation then
  raise exception 'DUPLICATE_REFERENCE';
end $$;

-- Which order belongs to a ticket channel (used when a customer posts a screenshot).
create or replace function public.discord_channel_order(p_channel_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'status', o.status,
                            'payment_method', o.payment_method, 'total_tnd', o.total_tnd,
                            'owner_discord_id', p.discord_id)
  from public.tickets t
  join public.orders o on o.id = t.order_id
  join public.profiles p on p.id = o.user_id
  where t.discord_channel_id = p_channel_id and t.status = 'open'
  limit 1;
$$;

-- Channel id of a ticket (the bridge fills it in a moment after the ticket is created).
create or replace function public.discord_ticket_channel(p_ticket_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select discord_channel_id from public.tickets where id = p_ticket_id;
$$;

revoke all on function public.discord_place_order(text, uuid, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.discord_submit_proof(text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.discord_channel_order(text) from public, anon, authenticated;
revoke all on function public.discord_ticket_channel(uuid) from public, anon, authenticated;
grant execute on function public.discord_place_order(text, uuid, jsonb, text, text) to service_role;
grant execute on function public.discord_submit_proof(text, uuid, text, text) to service_role;
grant execute on function public.discord_channel_order(text) to service_role;
grant execute on function public.discord_ticket_channel(uuid) to service_role;
