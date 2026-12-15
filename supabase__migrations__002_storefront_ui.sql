-- ============================================================================
-- DINAR PAY — 002_storefront_ui.sql  (run AFTER 001_init.sql, once)
-- Storefront redesign: badges, trending flag, cached ratings, hero slides CMS,
-- verified-buyer reviews, AI Tools / Streaming catalogue.
-- ============================================================================

-- 1. Products: storefront badge, trending flag, cached rating stats
alter table public.products
  add column if not exists badge_text text,
  add column if not exists is_trending boolean not null default false,
  add column if not exists rating_avg numeric(2,1) not null default 0,   -- 0 = no reviews yet (UI hides stars)
  add column if not exists review_count int not null default 0;

do $$ begin
  alter table public.products add constraint products_badge_check
    check (badge_text is null or badge_text in ('Instant','Best seller','Trending','New product'));
exception when duplicate_object then null; end $$;

-- 2. Hero carousel slides (managed from /admin/storefront)
create table if not exists public.hero_slides (
  id uuid primary key default gen_random_uuid(),
  sort_order int not null default 0,
  headline text not null,
  highlight_badge text,
  subtitle text not null,
  price_sticker_text text,                                  -- fixed text, e.g. "Instant Key". Empty => live price of product_id
  product_id uuid references public.products(id) on delete set null,
  cta_text text not null default 'ORDER NOW',
  cta_href text not null default '/shop',
  gradient_from text not null default '#3B66D6' check (gradient_from ~ '^#[0-9A-Fa-f]{6}$'),
  gradient_to text not null default '#2B4C9B' check (gradient_to ~ '^#[0-9A-Fa-f]{6}$'),
  artwork_url text,
  feature_pills jsonb not null default '[]',                -- [{"icon":"zap","label":"Instant Delivery"}]
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_hero_slides_order on public.hero_slides(sort_order) where is_active;

-- 3. Verified-buyer reviews (inserted only through submit_review())
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  rating int not null check (rating between 1 and 5),
  comment text not null check (length(btrim(comment)) between 5 and 600),
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index if not exists idx_reviews_product on public.product_reviews(product_id, created_at desc);
create index if not exists idx_reviews_featured on public.product_reviews(is_featured, created_at desc);

-- 4. Keep products.rating_avg / review_count in sync
create or replace function public.update_product_rating_stats() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pid uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products set
    rating_avg = coalesce((select round(avg(rating)::numeric, 1) from public.product_reviews where product_id = v_pid), 0),
    review_count = (select count(*) from public.product_reviews where product_id = v_pid)
  where id = v_pid;
  return null;
end $$;
drop trigger if exists trg_product_reviews_stats on public.product_reviews;
create trigger trg_product_reviews_stats after insert or update or delete on public.product_reviews
  for each row execute function public.update_product_rating_stats();

-- 5. RPCs
create or replace function public.can_review_product(p_product_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'purchased', exists (
      select 1 from public.orders o join public.order_items oi on oi.order_id = o.id
      join public.product_variants v on v.id = oi.variant_id
      where o.user_id = auth.uid() and o.status = 'completed' and v.product_id = p_product_id),
    'already_reviewed', exists (select 1 from public.product_reviews r where r.product_id = p_product_id and r.user_id = auth.uid()));
$$;

create or replace function public.submit_review(p_product_id uuid, p_rating int, p_comment text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'INVALID_RATING'; end if;
  if length(btrim(coalesce(p_comment, ''))) < 5 then raise exception 'INVALID_COMMENT'; end if;
  select o.id into v_order from public.orders o
    join public.order_items oi on oi.order_id = o.id
    join public.product_variants v on v.id = oi.variant_id
   where o.user_id = auth.uid() and o.status = 'completed' and v.product_id = p_product_id
   order by o.created_at desc limit 1;
  if v_order is null then raise exception 'NOT_VERIFIED_BUYER'; end if;
  insert into public.product_reviews(product_id, user_id, order_id, rating, comment)
  values (p_product_id, auth.uid(), v_order, p_rating, left(btrim(p_comment), 600)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'ALREADY_REVIEWED';
end $$;

-- Public review feed (masked buyer names; profiles stay private)
create or replace function public.public_reviews(p_product_id uuid default null, p_limit int default 12, p_featured_first boolean default true)
returns table(id uuid, rating int, comment text, created_at timestamptz, buyer_name text, is_featured boolean, product_title text, product_slug text)
language sql stable security definer set search_path = public as $$
  select r.id, r.rating, r.comment, r.created_at,
         initcap(left(split_part(coalesce(nullif(p.username, ''), 'Customer'), ' ', 1), 14)),
         r.is_featured, pr.title, pr.slug
  from public.product_reviews r
  join public.profiles p on p.id = r.user_id
  join public.products pr on pr.id = r.product_id
  where (p_product_id is null or r.product_id = p_product_id) and pr.is_active
  order by (case when p_featured_first then r.is_featured end) desc nulls last, r.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- 6. RLS + grants (001 revoked default privileges, so grant explicitly)
alter table public.hero_slides enable row level security;
alter table public.product_reviews enable row level security;

create policy hero_read on public.hero_slides for select to anon, authenticated using (is_active or public.is_staff());
create policy hero_staff_write on public.hero_slides for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy reviews_staff_all on public.product_reviews for all to authenticated using (public.is_staff()) with check (public.is_staff());

grant select on public.hero_slides to anon, authenticated;
grant insert, update, delete on public.hero_slides to authenticated;
grant select, delete on public.product_reviews to authenticated;
grant update (is_featured) on public.product_reviews to authenticated;
grant execute on function public.public_reviews(uuid, int, boolean) to anon, authenticated;
grant execute on function public.can_review_product(uuid), public.submit_review(uuid, int, text) to authenticated;
grant all on public.hero_slides, public.product_reviews to service_role;
grant execute on function public.update_product_rating_stats() to service_role;

do $$ begin
  alter publication supabase_realtime add table public.hero_slides;
exception when others then null; end $$;

-- 7. Catalogue: categories, badges, AI Tools & Streaming (adjust prices/costs in Admin -> Inventory)
update public.products set category = 'Top ups' where slug in ('valorant-points', 'league-of-legends-rp', 'virtual-usd-topup');
update public.products set badge_text = 'Best seller', is_trending = true where slug = 'valorant-points';
update public.products set badge_text = 'Instant' where slug in ('steam-wallet-cards', 'discord-nitro', 'psn-cards');
update public.products set badge_text = 'Trending' where slug = 'league-of-legends-rp';
update public.products set badge_text = 'New product' where slug = 'virtual-usd-topup';

insert into public.products (title, slug, description, category, game_tag, input_schema, badge_text, is_trending) values
 ('Claude AI Pro', 'claude-ai-pro',
  'Claude Pro for higher usage limits and priority access. Delivered to the account email you provide.',
  'AI Tools', 'ai', '{"requires_riot_id": false, "regions": [], "requires_target": true, "target_label": "Account email to upgrade"}', 'Best seller', true),
 ('ChatGPT Plus', 'chatgpt-plus',
  'ChatGPT Plus subscription activated on your own account. Fast manual delivery by our staff.',
  'AI Tools', 'ai', '{"requires_riot_id": false, "regions": [], "requires_target": true, "target_label": "Account email to upgrade"}', 'Trending', true),
 ('Netflix Premium', 'netflix-premium',
  'Netflix Premium plan, activated for your profile.',
  'Streaming', 'stream', '{"requires_riot_id": false, "regions": [], "requires_target": true, "target_label": "Email for your Netflix profile"}', 'New product', false),
 ('Spotify Premium', 'spotify-premium',
  'Spotify Premium individual plan on your own account.',
  'Streaming', 'stream', '{"requires_riot_id": false, "regions": [], "requires_target": true, "target_label": "Spotify account email"}', null, false),
 ('Shahid VIP', 'shahid-vip',
  'Shahid VIP for Arabic series, movies and live sport.',
  'Streaming', 'stream', '{"requires_riot_id": false, "regions": [], "requires_target": true, "target_label": "Shahid account email"}', null, false)
on conflict (slug) do nothing;

insert into public.product_variants (product_id, name, price_tnd, supplier_cost_usd, use_dynamic_rate, delivery_type)
select p.id, v.name, v.price, v.cost, false, 'manual_topup'
from public.products p
join (values
  ('claude-ai-pro', 'Claude Pro · 1 Month', 79.90, 18.00),
  ('chatgpt-plus', 'ChatGPT Plus · 1 Month', 81.90, 18.50),
  ('netflix-premium', 'Netflix Premium · 1 Month', 24.90, 5.50),
  ('netflix-premium', 'Netflix Premium · 3 Months', 69.90, 15.50),
  ('spotify-premium', 'Spotify Premium · 1 Month', 14.90, 3.20),
  ('spotify-premium', 'Spotify Premium · 3 Months', 41.90, 9.00),
  ('shahid-vip', 'Shahid VIP · 1 Month', 19.90, 4.30)
) as v(slug, name, price, cost) on v.slug = p.slug
where not exists (select 1 from public.product_variants x where x.product_id = p.id and x.name = v.name);

insert into public.hero_slides (sort_order, headline, highlight_badge, subtitle, price_sticker_text, product_id, cta_text, cta_href,
                                gradient_from, gradient_to, feature_pills)
select s.ord, s.headline, s.badge, s.subtitle, s.sticker, p.id, 'ORDER NOW', '/product/' || s.slug, s.g1, s.g2, s.pills::jsonb
from (values
  (1, 'claude-ai-pro', 'Claude AI', 'PRO', 'Higher usage limits for your daily work. Paid in dinars, delivered fast.', null,
   '#3B66D6', '#2B4C9B', '[{"icon":"gauge","label":"Higher Usage Limits"},{"icon":"zap","label":"Fast Delivery"},{"icon":"wallet","label":"D17 & Flouci"},{"icon":"headset","label":"24/7 Discord Support"}]'),
  (2, 'valorant-points', 'Valorant Points', null, 'Top up your Riot account for EUW, MENA, TR and NA.', null,
   '#6E96F5', '#2B4C9B', '[{"icon":"zap","label":"Delivered in Minutes"},{"icon":"shield","label":"Safe Riot ID Top-up"},{"icon":"wallet","label":"D17 & Flouci"},{"icon":"headset","label":"Live Support"}]'),
  (3, 'steam-wallet-cards', 'Steam Gift Cards', 'USD', 'Digital Steam codes in your key vault right after payment.', 'Instant Key',
   '#38BDF8', '#2B4C9B', '[{"icon":"key","label":"Instant Key"},{"icon":"globe","label":"Global & USD"},{"icon":"wallet","label":"D17 & Flouci"},{"icon":"headset","label":"Live Support"}]'),
  (4, 'chatgpt-plus', 'ChatGPT Plus', null, 'Activated on your own account by our staff.', null,
   '#3B66D6', '#1B3374', '[{"icon":"sparkles","label":"Latest Models"},{"icon":"zap","label":"Fast Activation"},{"icon":"wallet","label":"D17 & Flouci"},{"icon":"headset","label":"24/7 Discord Support"}]')
) as s(ord, slug, headline, badge, subtitle, sticker, g1, g2, pills)
join public.products p on p.slug = s.slug
where not exists (select 1 from public.hero_slides);
