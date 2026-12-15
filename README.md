# Dinar Pay — Tunisian Gaming Marketplace, Virtual USD Exchange & Discord-synced Support

Next.js 14 (App Router, TypeScript strict, Tailwind) + Supabase (Postgres, Auth, Storage, Realtime, Deno Edge Functions) + discord.js v14 bot.
Design: palette taken from the logo: royal blue (`#2B4C9B`) on soft off-white (`#F0EEEC`) with white cards; Discord blurple (`#5865F2`) for live support. Tokens live in `tailwind.config.ts` (`white` = ink navy, `snow` = true white).

## Layout
```
src/                      Next.js app (home, shop, category/[slug], product, custom-usd, cart, checkout, auth, dashboard/*, admin/* incl. admin/storefront, api/*)
src/components/{layout,storefront,product,cart,support,admin}   Navbar, hero, carousels, reviews, cart drawer, Discord widget, CMS
supabase/migrations/      001_init.sql  schema · RLS · SECURITY DEFINER RPCs · triggers · storage · seed
                          002_storefront_ui.sql  hero_slides · product_reviews · badges · AI Tools & Streaming catalogue (run after 001)
                          000_reset.sql  DANGER: wipes all Dinar Pay tables so you can re-run 001 + 002
supabase/functions/       discord-oauth-callback · discord-ticket-bridge · bot-webhook-receiver
discord-bot/              standalone bot (index.js)
public/brand/             original logo image
```

## Setup
1. **Supabase**: create a project, run `supabase/migrations/001_init.sql`, then `002_storefront_ui.sql`, then `003_storefront_media.sql`, then `004_admin_everything.sql`, then `005_discord_shop.sql`, then `006_discord_admin.sql`, then `007_discord_posts.sql`, then `008_image_fit.sql`, then `009_discord_setup.sql`, in the SQL editor (or `supabase db push`). Each runs once.
   Enable *Auth → Providers → Discord* (for "Continue with Discord") and add `https://YOUR-SITE/auth/callback` to redirect URLs.
2. **Admin**: `firaslajmi0@gmail.com` is promoted to admin automatically when it signs up (keep Supabase email confirmation on). Others: `update public.profiles set role = 'admin' where email = '...';`
3. **Edge Functions**
   ```
   cp supabase/functions/.env.example supabase/functions/.env   # fill in
   supabase secrets set --env-file supabase/functions/.env
   supabase functions deploy discord-oauth-callback discord-ticket-bridge bot-webhook-receiver --no-verify-jwt
   ```
4. **Wire the DB → Discord bridge** (SQL editor):
   ```sql
   insert into public.internal_config(key, value) values
     ('bridge_url', 'https://<ref>.supabase.co/functions/v1/discord-ticket-bridge'),
     ('internal_webhook_secret', '<INTERNAL_WEBHOOK_SECRET>');
   ```
   (needs the `pg_net` extension — enable it under Database → Extensions.)
5. **Discord**: create an application + bot, enable *Server Members* and *Message Content* intents, invite with `bot applications.commands` and permissions Manage Channels / Manage Messages / Send / Embed / Attach / Read History. Add the OAuth redirect `https://YOUR-SITE/api/discord/callback`. Create a tickets category, `#admin-orders`, `#ticket-logs` and a staff role; put their IDs in the env files.
6. **Web app**: `cp .env.example .env.local`, fill in, `npm install && npm run dev`.
7. **Bot**: `cd discord-bot && cp .env.example .env && npm install && npm start`, then run `/setup-panel` in your support channel.
8. In **Admin → Settings** replace the placeholder D17 / Flouci / Sobflous / RIB details, then **Admin → Inventory** to import keys.

`INTERNAL_WEBHOOK_SECRET` must be identical in the web `.env`, the bot `.env`, the Edge Function secrets and `internal_config`.

## How it fits together
- **Keys never reach the browser.** `digital_keys` has RLS enabled with no policies and no grants; `order_items.delivered_code` has no column grant. Keys are claimed with `FOR UPDATE SKIP LOCKED` inside `checkout_cart_with_wallet` / `admin_fulfill_order`, and released to the owner only through `reveal_order_key()` (audited).
- **Prices are server-side.** The cart sends variant IDs; `_build_order` re-prices from the DB, validates Riot ID/region and computes the custom-USD fee.
- **Anti-fraud**: unique index + `submit_payment_proof` reject exact duplicate references; staff see near-matches (case/punctuation/edit-distance ≤ 2) in red. `audit_logs` is append-only (trigger).
- **Discord sync**: ticket/message/order inserts fire `pg_net` → `discord-ticket-bridge`; Discord messages go bot → `bot-webhook-receiver` (idempotent on `discord_message_id`; bots ignored, relayed rows marked to prevent echo loops). Linking Discord runs `UPDATE tickets SET user_id … WHERE discord_user_id … AND user_id IS NULL`.
- **Order lifecycle**: `pending_payment → verifying → processing → completed`. Manual top-ups stay `processing` until staff deliver (admin UI, `/deliver`, or the Discord buttons); VIP cashback, `total_spent_tnd` and affiliate commission (share of net profit) are granted once on completion.

## Notes
- A promo/referral discount can exceed a variant's margin; commission is only paid on positive profit.
- Refund (admin) is limited to `processing` orders with nothing delivered.

## Storefront notes
- Homepage hero, carousels, category counts, search and ratings all read live Supabase data. Manage banners, product badges / Trending row and reviews in **Admin → Storefront**.
- **Reviews are real only**: `submit_review()` requires a completed order containing the product; no fake reviews are seeded. Stars are hidden until a product has at least one review.
- The AI Tools (Claude Pro, ChatGPT Plus) and Streaming (Netflix, Spotify, Shahid) products in 002 are seeded with **placeholder prices and supplier costs**. Set the real ones in **Admin → Inventory** (cost drives profit and affiliate commission).
- Payment screenshots and chat attachments are compressed in the browser (max 1200 px, WebP/JPEG) before upload. Ctrl+V pastes screenshots in chat.

## Colours after switching to the logo palette
If you already ran 002 before the palette change, your hero slides still have the old orange colours. Update them once in **Admin → Storefront** (gradient colours), or run:
```sql
update public.hero_slides set gradient_from = '#3B66D6', gradient_to = '#2B4C9B';
```

## Troubleshooting
Open `/status` on your site: it checks your keys, the three SQL scripts, products and image storage, and tells you what to fix. A crashing page now shows the real error message with a link to this page.
Image uploads in Admin → Inventory and Admin → Storefront need `003_storefront_media.sql`.

## What the admin can change (Admin panel)
Store name, tagline, footer and social links (Settings) · prices, rates, margins and payment numbers (Settings) · home banners, badges and trending (Storefront) · categories with colours, icons and order (Categories) · products, variants, images, order, delete (Inventory) · keys import and clear unsold keys (Inventory) · promo codes, edit and delete (Promos) · user roles and wallet add/remove (Users). `004_admin_everything.sql` is needed for categories, store details, product order and wallet changes.

## Discord shop (Buy button in Discord)
Run `005_discord_shop.sql`, redeploy `bot-webhook-receiver`, then restart the bot. In Discord (staff only):
- `/post-product` — pick a product, the bot posts it with a green **Buy** button.
- `/post-shop [category]` — posts every active product (or one category).
- `/refresh-listings` — updates prices and stock on the posts in the current channel.

Customer flow: Buy → choose option → account details (Riot ID, region…) → payment method → order + private ticket → customer uploads the payment screenshot in the ticket → **Submit as payment proof** + reference → the proof lands in `#admin-orders` with Approve / Reject. Customers must have logged in on the website with the same Discord account. Set `SITE_URL` in `discord-bot/.env`.

## Community bot features
`/announce` (embed + optional @everyone/@here/role ping), `/role-panel` (members pick their own roles with buttons; admin-level roles are refused), `/verify` (Customer + VIP role for members who linked Discord on the website), welcome message and auto role for new members, `/kick` `/ban` `/timeout` `/clear`, `/add` `/remove` for ticket channels, `/help`. Optional IDs go in `discord-bot/.env` (WELCOME_CHANNEL_ID, AUTO_ROLE_ID, CUSTOMER_ROLE_ID, VIP_ROLE_*). The bot's role must sit ABOVE the roles it gives.

## Manage Discord from the website (Admin → Discord)
Run `006_discord_admin.sql`, then deploy: `npx.cmd supabase functions deploy discord-admin bot-webhook-receiver --no-verify-jwt`. Admin → Discord lets an admin send announcements, post products / the whole shop with Buy buttons, post the ticket panel and role panels, set welcome text and Customer / VIP / auto roles, and kick / ban / mute / unban by user ID. Settings saved there override the matching `.env` values of the bot (refreshed every 30 seconds). Every action is written to the audit log.

Posts made from Admin → Discord are listed at the bottom of that page (needs `007_discord_posts.sql`): **Refresh** updates a product post with the latest price and stock, **Delete** removes the message in Discord.

## Product pictures and logos
In Admin → Inventory → Edit product, upload your own picture and choose **Image style**: *Photo or banner* fills the card, *Logo* shows it whole and centred on a soft background (needs `008_image_fit.sql`). Products with no picture get a generated cover that shows the product name. Only upload logos and artwork you have the right to use.

**Bulk pictures:** Admin → Inventory → *Bulk pictures*. Drop many images at once; each is matched to a product by its file name (e.g. `netflix-premium.png`), you can fix any match, choose *Fill the card* or *Logo*, then save.

**Bot setup on the website:** Admin → Discord → *Bot setup* lets you pick the Tickets category, `#admin-orders`, `#ticket-logs` and the Staff role from dropdowns, or press *Find or create them for me*. These override the same values in `discord-bot/.env` and in the Edge Function secrets (needs `009_discord_setup.sql`; redeploy `discord-admin`, `discord-ticket-bridge`, `bot-webhook-receiver`).

### Ticket system and activity log (migration 010)
Admin → Discord → **Ticket system**: turn Discord ticket creation on or off, set the max open tickets per customer, edit the panel title/text, the welcome message inside new tickets, and up to 5 ticket buttons (label, subject, and what they count as). Save, then post the panel. **Activity log**: pick a channel and the bot writes a card for opened/closed tickets, approved/rejected orders and top-ups, and admin-panel changes (with an "Open Panel" button when SITE_URL is https). After updating, redeploy `discord-admin bot-webhook-receiver discord-ticket-bridge` and restart the bot.

### Build my shop (Admin → Discord)
One button creates a read-only channel per product (inside a Discord category per product category, reusing existing categories with the same name) and posts the card with its Buy button. Run it again after adding products; "Update all prices and stock" refreshes every posted card. Redeploy `discord-admin` after updating.

### Two-way product sync (migration 011)
Website → Discord: tick "Post new products to Discord automatically" in Admin → Discord → Build my shop; the bot builds the channel within a minute. Discord → website: staff run `/add-product` (name, category, options `name | price`, optional description and image); the product is created on the website with manual top-up delivery and its Discord channel is built. Add instant keys in the website Inventory. Redeploy `discord-admin bot-webhook-receiver` and restart the bot.

### Server roles, add product, categories and channels (Admin → Discord)
(Update: **Use my existing channels as products** adds products to the website and posts the Buy button in channels you already have, without creating channels.)
**Server roles** creates CEO, Staff, Ticket Support, Client Verified (and your own) and wires Staff/Client Verified into the bot settings if empty. **Add a product** creates it on the website and its Discord channel with the Buy → ticket → screenshot → Approve/Reject flow. **Categories and channels** creates server structure. Redeploy `discord-admin bot-webhook-receiver` after updating (no new SQL).

### Hide tickets on the website (migration 012)
Admin → Settings → Storefront → "Show tickets and live chat on the website". Default is OFF: the Tickets tab, footer link, live-chat button, dashboard ticket card and order "Chat" links are hidden. Tickets keep working in Discord and by direct link. Needs `012_hide_tickets.sql`.

### Live supplier stock, stock counts and the support desk (migration 013)
- **Supplier link per option** (Admin → Inventory → edit a variant → "Supplier page link", for example `https://wassitistore.com/p/916`). The bot asks the `bot-webhook-receiver` function every 5 minutes to read each linked page ("In stock" / "Out of stock", and the price in $). An option is shown as out of stock on the website and in Discord when the supplier says so, when your own unit count reaches 0, or when you mark it by hand. Press "Check supplier stock now" in Inventory for an instant check. If the supplier site cannot be read, the last known state is kept.
- **Units**: "Units I can still sell" per manual option; every order subtracts, rejected or refunded orders give units back. "Only N left" shows on the website and on the Discord cards; the activity log gets Out of stock / Low stock / Back in stock lines.
- **Support desk** (Admin → Tickets): edit subject/type/priority/assignee, private notes, quick replies, filters, delete closed tickets (admin), and a **Custom help** ticket type (also a Discord button).
- Redeploy: `npx.cmd supabase functions deploy discord-admin bot-webhook-receiver discord-ticket-bridge --no-verify-jwt`, then restart the bot.
