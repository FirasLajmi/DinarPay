# Dinar Pay: developer guide

Welcome. This is a Tunisian digital marketplace (game top-ups, gift cards, AI tools, streaming, a Virtual USD exchange) with Discord-synced support and a Discord shop. Prices are in TND.

**Read this first, then `README.md`** (it has the full feature list and setup steps).

## 1. The big picture

| Part | Tech | Where | Runs |
|---|---|---|---|
| Website | Next.js 14 (App Router), TypeScript strict, Tailwind | `src/` | locally with `npm run dev`, or on a host such as Vercel |
| Database, auth, files, realtime | Supabase (Postgres, Auth, Storage, Realtime) | `supabase/migrations/` | Supabase cloud |
| Server logic that must not run in the browser | Supabase Edge Functions (Deno) | `supabase/functions/` | Supabase cloud |
| Discord bot | discord.js v14 | `discord-bot/` | a PC or a server that stays on |

How they talk:
- The **website** talks to Supabase directly (anon key + the user's login). Security is enforced by **RLS policies and SECURITY DEFINER functions in SQL**, not by the website code.
- The **bot never touches the database**. It only calls the Edge Function `bot-webhook-receiver` with `Authorization: Bearer <INTERNAL_WEBHOOK_SECRET>`.
- **Database triggers** call `discord-ticket-bridge` (through pg_net) so tickets opened on the website get a Discord channel.
- The **admin page "Discord"** calls `discord-admin`. That function checks the caller is an admin, then uses the bot token to act on the Discord server.
- Settings that an admin can change from the website (ticket category, staff role, ticket buttons, log channel…) live in the one-row table `discord_config`. These DB values override `.env` and secrets. Functions cache them for 15 seconds, the bot refreshes every 30 seconds.

## 2. Rules that must not be broken

1. **`digital_keys` must never reach the browser.** Game keys and gift card codes are only read by Edge Functions and SECURITY DEFINER RPCs. Never add a client-side select on that table.
2. **No secrets in the browser.** Only `NEXT_PUBLIC_*` variables may be used in client code. The Supabase service role key, the bot token and `INTERNAL_WEBHOOK_SECRET` stay server-side.
3. **Admin is stored in the database** (`profiles.role = 'admin'`), never in an env file. The email `firaslajmi0@gmail.com` is promoted to admin by the SQL migration when it signs up.
4. **Money and stock changes go through SQL RPCs** (wallet, orders, keys). Do not update `wallet_balance_tnd` or key rows from the client.
5. The Edge Functions called by the bot or by triggers check `INTERNAL_WEBHOOK_SECRET`. `discord-admin` checks the user's JWT and `role = 'admin'` inside the code, and is deployed with `--no-verify-jwt`.
6. Mobile first. Check every change at phone width.
7. Do not draw or copy other companies' logos. Product pictures are uploaded by the admin (Inventory → Image style, or Bulk pictures).

## 3. Folder map

```
src/app/                    pages (home, shop, category, product, cart, checkout, custom-usd, dashboard/*, auth, status)
src/app/admin/              admin panel: orders, tickets, inventory, promos, categories, users, settings,
                            storefront (hero/reviews), audit, discord
src/app/api/                server routes (ticket close, Discord link callback…)
src/components/             storefront, product, cart, support (Discord widget), admin (ImageUpload, BulkImages…)
src/lib/                    supabase clients, cart, catalog, types.ts, utils, toast
supabase/migrations/        001 … 011 (see section 5)
supabase/functions/         _shared (common.ts, discord.ts, shop.ts), bot-webhook-receiver,
                            discord-admin, discord-ticket-bridge, discord-oauth-callback
discord-bot/                index.js (tickets, shop, Buy flow), community.js (roles, welcome, moderation)
```

Design tokens are in `tailwind.config.ts`: brand blue `#2B4C9B`, `white` is remapped to dark ink navy and `snow` is real white. Check this before using colour classes.

## 4. Run it locally (Windows PowerShell)

Use `npm.cmd` and `npx.cmd` (PowerShell blocks the plain `npm` script on some PCs).

```
cd dinar-pay
npm.cmd install
copy .env.example .env.local        # then fill the values (section 6)
npm.cmd run dev                     # http://localhost:3000
npm.cmd run typecheck               # run before every commit
npm.cmd run lint
```

Bot:
```
cd discord-bot
npm.cmd install
# create discord-bot\.env (section 6)
npm.cmd start
```

## 5. Database

Migrations are in `supabase/migrations/`. Run them **in order** in Supabase → SQL Editor. They are written to be safe to run twice.

| File | Purpose |
|---|---|
| 000_reset | DANGER: wipes everything. Only for a fresh start in development |
| 001_init | schema, RLS, RPCs, triggers, storage, seed data |
| 002–003 | storefront (hero, reviews, badges), media buckets |
| 004 | admin everything (categories table, store info, wallet adjust, clear unsold keys) |
| 005 | Discord shop RPCs (service_role only) |
| 006–007 | `discord_config`, `discord_posts` |
| 008 | product image fit |
| 009–011 | bot setup columns, ticket system and log settings, auto-post |
| 012 | switch to hide tickets on the website |
| 013 | stock counts, live supplier stock, ticket tools, canned replies, Custom Help |

There is a combined file for 004–011 if you only need the newer ones. When you change the schema, add a **new numbered migration**, keep it idempotent (`if not exists`, `drop policy if exists`…), and write the RLS policy in the same file. Do not edit old migrations that are already run in production.

Test any policy change with a non-admin account: customers must see only their own orders, tickets and wallet.

## 6. Environment variables

**Website `.env.local`**
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase → Project Settings → API
- `NEXT_PUBLIC_SITE_URL`: the public URL (`http://localhost:3000` locally)
- `INTERNAL_WEBHOOK_SECRET`: same value as the bot and the Edge Function secret
- `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`: Discord Developer Portal → OAuth2
- `SUPABASE_SERVICE_ROLE_KEY`: server-only, not needed by default

**Bot `discord-bot/.env`** (required): `SUPABASE_URL`, `BOT_WEBHOOK_URL` (`<project url>/functions/v1/bot-webhook-receiver`), `INTERNAL_WEBHOOK_SECRET`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`. Optional: `SITE_URL`, and ticket category / channel / staff role IDs (these are normally set on the website instead).

**Edge Function secrets** (Supabase → Edge Functions → Secrets): `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `INTERNAL_WEBHOOK_SECRET`, `SITE_URL`, plus the Discord OAuth values for `discord-oauth-callback`.

Never commit `.env`, `.env.local` or `discord-bot/.env`. Never paste a token or secret into chat, an issue or a screenshot. If one leaks, reset it right away.

## 7. Deploying

**Website:** any Next.js host. Set the same `NEXT_PUBLIC_*` and server variables there. When the real domain exists, also set `SITE_URL` (Edge Function secret) and add the redirect URIs in Supabase Auth and in the Discord portal: `https://<project>.supabase.co/auth/v1/callback` and `https://<your-site>/api/discord/callback`.

**Edge Functions** (from the project folder):
```
npx.cmd supabase login
npx.cmd supabase link --project-ref sstfhquqiitvdipnvoxh
npx.cmd supabase functions deploy discord-admin bot-webhook-receiver discord-ticket-bridge --no-verify-jwt
npx.cmd supabase functions deploy discord-oauth-callback --no-verify-jwt
```
Redeploy a function whenever you change it or `supabase/functions/_shared/*`.

**Bot:** needs a machine that stays on (a small VPS, or a PC). Run it with pm2 or a service so it restarts. The Buy button, tickets and Approve/Reject only work while the bot is running. Buy-flow sessions are in memory, so a restart cancels purchases in progress.

## 8. Discord setup in short

1. Developer Portal → the bot application → Bot: turn on **Server Members Intent** and **Message Content Intent**. Reset the token and keep it private.
2. Invite the bot with scopes `bot` and `applications.commands`, with Administrator (simplest) or Manage Channels, Manage Roles, Send Messages, Embed Links, Attach Files, Read Message History. Keep the bot's role above the roles it manages.
3. Website → Admin → Discord:
   - **Bot setup**: choose the tickets category, staff role, #admin-orders and #ticket-logs (or "Find or create them for me").
   - **Ticket system**, **Activity log**, **Server roles**, **Use my existing channels as products**, announcements, role panel, welcome message and moderation are all there.
4. Post the ticket panel in the support channel.

## 9. How the main flows work

- **Website order:** cart → checkout → order created by an RPC (wallet, D17, Flouci, Sobflous or bank) → payment proof uploaded to the private `payment-receipts` bucket → admin approves in Admin → Orders → delivery (instant key from `digital_keys`, or manual).
- **Website ticket:** the user opens a ticket → trigger → `discord-ticket-bridge` creates a private Discord channel → messages sync both ways (Realtime + the bot relay).
- **Discord Buy:** the product card has a Buy button → variant → details → payment method → order via `discord_place_order` → ticket channel → customer sends the screenshot → bot submits the proof → an embed with Approve / Reject appears in #admin-orders.
- **Admin from the website:** every Discord action in Admin → Discord goes through `discord-admin` and is audit-logged (Admin → Audit log).
- **Activity log:** `logEvent()` in `_shared/discord.ts` posts a small card to the chosen log channel for tickets, orders and admin changes. It never throws.

## 10. Where to change things

| I want to… | Look at |
|---|---|
| Change a page or component | `src/app/...`, `src/components/...` |
| Change colours or fonts | `tailwind.config.ts`, `src/app/globals.css` |
| Change who can read or write data | a new SQL migration (RLS policies) |
| Add a Discord admin action | `supabase/functions/discord-admin/index.ts` (add a `case`, then a button in `src/app/admin/discord/page.tsx`) |
| Add a bot command | `discord-bot/index.js` (the `commands` list and the interaction switch) |
| Add a bot to database call | a new `case` in `bot-webhook-receiver/index.ts` plus the `receiver('name')` call in the bot |
| Change the product card posted in Discord | `listing()` in `supabase/functions/_shared/shop.ts` (and `listing()` in `discord-bot/index.js` for the bot's own posts) |

## 11. Testing checklist before you push

- `npm.cmd run typecheck` and `npm.cmd run lint` pass.
- Log in as a **customer** and as the **admin**. A customer must never see admin pages, other people's orders, or any key.
- Phone width looks right.
- If you touched SQL: run the migration twice on a copy of the database, and test the policy with a non-admin user.
- If you touched an Edge Function: deploy it and run the action once from the admin page.
- If you touched the bot: restart it and press the buttons you changed in a test channel.

## 12. Known limits and open items

- Buy-flow sessions in the bot are in memory (lost on restart).
- No promo codes in the Discord checkout yet.
- The "enable ticket creation" switch only stops tickets opened from the Discord panel, not from the website.
- Placeholder prices exist for AI Tools and Streaming products and for the quick-start product templates. Set real prices in Admin → Inventory.
- The first Supabase secret key that was exposed earlier must be rotated (Supabase → Project Settings → API keys), and any leaked Discord bot token must be reset.
- The bot, the Edge Functions and the Discord admin page were written and syntax-checked without a real Discord server or browser run. Expect to fix small things on the first full run.
