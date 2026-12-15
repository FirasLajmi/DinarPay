// Dinar Pay Discord bot — product posts with Buy button, tickets, payment proofs, order approvals, live Discord -> Web relay.
// The bot never touches the database directly: every action goes through the
// bot-webhook-receiver Edge Function, authenticated with INTERNAL_WEBHOOK_SECRET.
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import {
  ActionRowBuilder, ActivityType, ButtonBuilder, ButtonStyle, ChannelType, Client, EmbedBuilder, Events,
  GatewayIntentBits, MessageFlags, ModalBuilder, PermissionFlagsBits, REST, Routes, SlashCommandBuilder,
  StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { communityCommands, registerCommunity } from './community.js';

// ---------------------------------------------------------------- config
const REQUIRED = [
  'SUPABASE_URL', 'BOT_WEBHOOK_URL', 'INTERNAL_WEBHOOK_SECRET', 'DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID',
]; // the ticket category, channels and Staff role can be chosen in Admin → Discord instead of .env
const missing = REQUIRED.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}
const cfg = {
  token: process.env.DISCORD_BOT_TOKEN,
  guildId: process.env.DISCORD_GUILD_ID,
  webhookUrl: process.env.BOT_WEBHOOK_URL,
  secret: process.env.INTERNAL_WEBHOOK_SECRET,
  ticketsCategory: process.env.TICKETS_CATEGORY_ID,
  adminOrders: process.env.ADMIN_ORDERS_CHANNEL_ID,
  staffRole: process.env.STAFF_ROLE_ID,
  siteUrl: (process.env.SITE_URL ?? '').replace(/\/$/, ''),
};
const BRAND = 0x3b66d6;

// Ticket category / channels / Staff role: chosen on the website (Admin → Discord) or in .env. Website wins.
async function loadSettings() {
  try {
    const { config } = await receiver('bot_config');
    if (config?.tickets_category_id) cfg.ticketsCategory = config.tickets_category_id;
    if (config?.admin_orders_channel_id) cfg.adminOrders = config.admin_orders_channel_id;
    if (config?.staff_role_id) cfg.staffRole = config.staff_role_id;
    cfg.autoPost = config?.auto_post_products === true;
    cfg.ticketsEnabled = config?.tickets_enabled !== false;
    cfg.welcomeTicket = config?.ticket_welcome_message || null;
    cfg.panelTitle = config?.panel_title || null;
    cfg.panelDescription = config?.panel_description || null;
    if (Array.isArray(config?.ticket_categories) && config.ticket_categories.length) cfg.ticketCategories = config.ticket_categories;
  } catch (e) {
    console.error('Could not load settings from the website:', e.message);
  }
}
const EPHEMERAL = MessageFlags.Ephemeral;

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
});

registerCommunity({ client, receiver: (...a) => receiver(...a), cfg, isStaff: (m) => isStaff(m), errText: (e) => errText(e), EPHEMERAL, BRAND });

// ---------------------------------------------------------------- receiver client
async function receiver(action, payload = {}, attempt = 0) {
  try {
    const res = await fetch(cfg.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.secret}` },
      body: JSON.stringify({ action, ...payload }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Receiver responded ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (e) {
    // one retry for transient network / 5xx failures (all receiver actions are idempotent or guarded)
    // never retry actions that create things (orders, payment proofs): a retry could duplicate them
    if (attempt < 1 && !['shop_order', 'shop_proof', 'shop_create_product'].includes(action) && (!e.status || e.status >= 500)) {
      await new Promise((r) => setTimeout(r, 800));
      return receiver(action, payload, attempt + 1);
    }
    throw e;
  }
}

const isStaff = (member) => !!member?.roles?.cache?.has(cfg.staffRole);
const slug = (s) => (s || 'user').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'user';
const tnd = (n) => `${Number(n).toFixed(2)} TND`;
const errText = (e) => `❌ ${String(e?.message ?? e).slice(0, 500)}`;

// ---------------------------------------------------------------- commands
const commands = [
  new SlashCommandBuilder().setName('setup-panel').setDescription('Post the support ticket panel in this channel (admin)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName('balance').setDescription('Show your Dinar Pay wallet balance, VIP tier and active orders'),
  new SlashCommandBuilder().setName('deliver').setDescription('Deliver an order with a code or note (staff)')
    .addIntegerOption((o) => o.setName('order_number').setDescription('Order number, e.g. 1042').setRequired(true).setMinValue(1))
    .addStringOption((o) => o.setName('code_or_note').setDescription('Game key, top-up confirmation or delivery note').setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder().setName('post-product').setDescription('Post a product with a Buy button in this channel (staff)')
    .addStringOption((o) => o.setName('product').setDescription('Start typing the product name').setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder().setName('post-shop').setDescription('Post all products (or one category) in this channel (staff)')
    .addStringOption((o) => o.setName('category').setDescription('Optional category name, e.g. Games').setRequired(false)),
  new SlashCommandBuilder().setName('refresh-listings').setDescription('Update the product posts in this channel with the latest prices and stock (staff)'),
  new SlashCommandBuilder().setName('add-product').setDescription('Add a new product to the website and build its channel here in Discord (staff)'),
  new SlashCommandBuilder().setName('close').setDescription('Close this ticket and save a transcript (staff or ticket owner)'),
].map((c) => c.toJSON()).concat(communityCommands);

client.once(Events.ClientReady, async (c) => {
  await loadSettings();
  setInterval(loadSettings, 30_000);
  // Read the supplier's pages (In stock / Out of stock, price) every 5 minutes for options that have a supplier link.
  let supplierBusy = false;
  setInterval(async () => {
    if (supplierBusy) return;
    supplierBusy = true;
    try {
      const r = await receiver('supplier_sync');
      if (r.changed?.length) console.log(`🔎 Supplier stock changed: ${r.changed.join(', ')}`);
    } catch (e) { console.error('Supplier check failed:', e.message); }
    supplierBusy = false;
  }, 5 * 60_000);
  // Keep the product cards in step with stock: out of stock, low stock, back in stock.
  let stockBusy = false;
  setInterval(async () => {
    if (stockBusy) return;
    stockBusy = true;
    try {
      const r = await receiver('shop_stock_sync');
      if (r.updated?.length) console.log(`📦 Stock changed, updated: ${r.updated.join(', ')}`);
    } catch (e) { console.error('Stock sync failed:', e.message); }
    stockBusy = false;
  }, 60_000);
  // Products added on the website get their Discord channel automatically (when switched on in Admin → Discord).
  let syncing = false;
  setInterval(async () => {
    if (!cfg.autoPost || syncing) return;
    syncing = true;
    try {
      const r = await receiver('shop_sync');
      if (r.done?.length) console.log(`🛍️  Posted to Discord: ${r.done.join(', ')}`);
      if (r.failed?.length) console.warn(`Could not post: ${r.failed.join(', ')}`);
    } catch (e) { console.error('Auto-post failed:', e.message); }
    syncing = false;
  }, 60_000);
  const unset = [['tickets category', cfg.ticketsCategory], ['staff role', cfg.staffRole], ['admin-orders channel', cfg.adminOrders]].filter(([, v]) => !v).map(([k]) => k);
  if (unset.length) console.warn(`⚠️  Not set yet: ${unset.join(', ')}. Choose them in the website: Admin → Discord → Bot setup.`);
  try {
    await new REST({ version: '10' }).setToken(cfg.token).put(Routes.applicationGuildCommands(c.user.id, cfg.guildId), { body: commands });
    console.log(`✅ Logged in as ${c.user.tag} — ${commands.length} slash commands registered`);
  } catch (e) {
    console.error('Failed to register slash commands', e);
  }
  c.user.setActivity('Dinar Pay tickets', { type: ActivityType.Watching });
});

// ---------------------------------------------------------------- ticket panel & creation
const DEFAULT_KINDS = [
  { key: 'order', label: '🛒 Order Support', subject: 'Order support', kind: 'order', enabled: true },
  { key: 'usd', label: '💵 Custom USD', subject: 'Custom USD request', kind: 'custom_usd', enabled: true },
  { key: 'general', label: '❓ General Help', subject: 'General help', kind: 'general', enabled: true },
  { key: 'custom_help', label: '🛠️ Custom Help', subject: 'Custom help request', kind: 'custom_help', enabled: true },
];
const activeKinds = () => (cfg.ticketCategories ?? DEFAULT_KINDS).filter((k) => k && k.enabled !== false && k.key && k.label).slice(0, 5);

const closeRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ticket_close').setLabel('🔒 Close Ticket').setStyle(ButtonStyle.Danger));

async function postPanel(interaction) {
  const embed = new EmbedBuilder()
    .setColor(BRAND)
    .setTitle(cfg.panelTitle || 'Dinar Pay Support')
    .setDescription(cfg.panelDescription || 'Need help with an order, a custom USD top-up, or anything else?\nPick a category below — a private channel opens for you and our staff.\n\n' +
      'Your ticket also appears in your **Dinar Pay dashboard** when your Discord account is linked, and messages sync live both ways.');
  const row = new ActionRowBuilder().addComponents(
    ...activeKinds().map((k, i) =>
      new ButtonBuilder().setCustomId(`ticket_open:${k.key}`).setLabel(String(k.label).slice(0, 80)).setStyle(i === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)));
  await interaction.channel.send({ embeds: [embed], components: [row] });
  await interaction.reply({ content: '✅ Support panel posted.', flags: EPHEMERAL });
}

async function openTicket(interaction, kindKey) {
  if (cfg.ticketsEnabled === false) {
    return interaction.reply({ content: 'Ticket creation is turned off right now. Please try again later.', flags: EPHEMERAL });
  }
  const found = (cfg.ticketCategories ?? DEFAULT_KINDS).find((k) => k.key === kindKey && k.enabled !== false);
  if (!found) {
    return interaction.reply({ content: 'This ticket option is no longer available. Ask staff to repost the panel.', flags: EPHEMERAL });
  }
  const kind = { ...found, category: ['order', 'custom_usd', 'general', 'custom_help'].includes(found.kind) ? found.kind : 'general', subject: found.subject || found.label };
  await interaction.deferReply({ flags: EPHEMERAL });
  const user = interaction.user;

  const pre = await receiver('ticket_precheck', { discord_user_id: user.id });
  if (!pre.ok) {
    return interaction.editReply(`You already have **${pre.open}** open tickets (limit ${pre.limit}). Please close one before opening another.`);
  }

  const channel = await interaction.guild.channels.create({
    name: `ticket-${slug(user.username)}-${randomBytes(2).toString('hex')}`,
    type: ChannelType.GuildText,
    parent: cfg.ticketsCategory,
    topic: `${kind.subject} · ${user.tag}`,
    permissionOverwrites: [
      { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.EmbedLinks] },
      { id: cfg.staffRole, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ManageMessages] },
      { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
    ],
  });

  let ticket;
  try {
    ticket = await receiver('create_ticket', {
      discord_user_id: user.id,
      discord_username: interaction.member?.displayName ?? user.username,
      channel_id: channel.id,
      category: kind.category,
      subject: kind.subject,
    });
  } catch (e) {
    await channel.delete('Ticket registration failed').catch(() => {});
    throw e;
  }

  const embed = new EmbedBuilder()
    .setColor(0x06b6d4)
    .setTitle(`🎫 Ticket #${ticket.ticket_number} — ${kind.subject}`)
    .setDescription((cfg.welcomeTicket || 'Describe your request and a staff member will reply here. Everything you write is mirrored to your Dinar Pay dashboard.') +
      (ticket.linked ? '' : '\n\n⚠️ Your Discord account is **not linked** yet. Link it on the website (Dashboard → Connections) to see this ticket there.'));
  await channel.send({
    content: `<@${user.id}> <@&${cfg.staffRole}>`,
    embeds: [embed],
    components: [closeRow()],
    allowedMentions: { users: [user.id], roles: [cfg.staffRole] },
  });
  await interaction.editReply(`✅ Your ticket is ready: ${channel}`);
}

async function closeTicket(interaction) {
  const channel = interaction.channel;
  if (!channel || channel.parentId !== cfg.ticketsCategory) {
    return interaction.reply({ content: 'This command only works inside a ticket channel.', flags: EPHEMERAL });
  }
  await interaction.deferReply({ flags: EPHEMERAL });
  try {
    await receiver('close_ticket', {
      channel_id: channel.id,
      actor_discord_id: interaction.user.id,
      actor_is_staff: isStaff(interaction.member),
      actor_name: interaction.member?.displayName ?? interaction.user.username,
      source: 'discord',
    });
    await interaction.editReply('🔒 Ticket closed. Transcript saved — this channel will be deleted in 5 seconds.');
    setTimeout(() => channel.delete('Ticket closed').catch(() => {}), 5000);
  } catch (e) {
    await interaction.editReply(errText(e));
  }
}

// ---------------------------------------------------------------- slash commands
async function cmdBalance(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const r = await receiver('balance', { discord_user_id: interaction.user.id });
  if (!r.linked) {
    return interaction.editReply('Your Discord account is not linked yet. Open **Dashboard → Connections** on the Dinar Pay website and press *Link Discord Account*.');
  }
  const orders = r.active_orders.length
    ? r.active_orders.map((o) => `• #${o.order_number} — ${o.status.replace('_', ' ')} — ${tnd(o.total_tnd)}`).join('\n')
    : 'No active orders';
  const embed = new EmbedBuilder().setColor(BRAND).setTitle(`${r.username}'s wallet`)
    .addFields(
      { name: 'Balance', value: tnd(r.wallet_balance_tnd), inline: true },
      { name: 'VIP tier', value: r.vip_tier, inline: true },
      { name: 'Total spent', value: tnd(r.total_spent_tnd), inline: true },
      { name: 'Active orders', value: orders })
    .setTimestamp();
  await interaction.editReply({ embeds: [embed] });
}

async function cmdDeliver(interaction) {
  if (!isStaff(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  await interaction.deferReply({ flags: EPHEMERAL });
  const orderNumber = interaction.options.getInteger('order_number', true);
  const note = interaction.options.getString('code_or_note', true);
  try {
    const r = await receiver('deliver', { discord_user_id: interaction.user.id, order_number: orderNumber, note });
    await interaction.editReply(`✅ Order **#${r.order_number}** → **${r.status}**. The customer was notified on the website${r.discord_channel_id ? ' and in the ticket channel' : ''}.`);
  } catch (e) {
    await interaction.editReply(errText(e));
  }
}


// ---------------------------------------------------------------- shop: product posts + Buy flow
const dt = (n) => `${Number(n).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} DT`;
const isStaffOrAdmin = (m) => isStaff(m) || !!m?.permissions?.has(PermissionFlagsBits.Administrator);
const METHOD_LABEL = { wallet: 'Wallet balance', d17: 'D17', flouci: 'Flouci', sobflous: 'Sobflous', bank: 'Bank transfer (RIB)' };
const validUrl = (u) => /^https?:\/\//i.test(u ?? '');

function listing(product) {
  const embed = new EmbedBuilder().setColor(BRAND).setTitle(product.title)
    .setDescription((product.description || 'Digital product delivered by Dinar Pay.').slice(0, 1800))
    .addFields(
      { name: 'Category', value: product.category, inline: true },
      { name: 'Status', value: !product.in_stock ? 'Out of stock' : product.variants.every((v) => !v.in_stock || v.low) ? 'Low stock' : 'In stock', inline: true })
    .setFooter({ text: `Product ID: ${product.id.slice(0, 6)}` });
  if (validUrl(product.image_url)) embed.setImage(product.image_url);
  const lines = product.variants.length
    ? product.variants.map((v) => `• ${v.name} — ${dt(v.price_tnd)}${!v.in_stock ? ' (out of stock)' : v.low ? ` (only ${v.units} left)` : ''}`).join('\n')
    : 'No options available right now.';
  const variants = new EmbedBuilder().setColor(0x10b981).setTitle('Variants').setDescription(lines.slice(0, 3900));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`buy:${product.id}`).setLabel('Buy').setStyle(ButtonStyle.Success).setDisabled(!product.in_stock));
  return { embeds: [embed, variants], components: [row] };
}

async function cmdPostProduct(interaction) {
  if (!isStaffOrAdmin(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  await interaction.deferReply({ flags: EPHEMERAL });
  const id = interaction.options.getString('product', true);
  const { products } = await receiver('shop_list', { ids: [id] });
  if (!products[0]) return interaction.editReply('❌ Product not found. Pick one from the list while typing.');
  await interaction.channel.send(listing(products[0]));
  await interaction.editReply(`✅ Posted **${products[0].title}**.`);
}

async function cmdAddProduct(interaction) {
  if (!isStaffOrAdmin(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  const field = (id, label, style, required, ph, max) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setPlaceholder(ph).setMaxLength(max));
  const modal = new ModalBuilder().setCustomId('add_product_modal').setTitle('Add a product')
    .addComponents(
      field('title', 'Product name', TextInputStyle.Short, true, 'Free Fire Diamonds', 120),
      field('category', 'Category (as on the website)', TextInputStyle.Short, true, 'Gift Cards', 60),
      field('variants', 'Options, one per line: name | price in DT', TextInputStyle.Paragraph, true, '110 Diamond | 4.9\n231 Diamond | 8.9', 900),
      field('description', 'Description (optional)', TextInputStyle.Paragraph, false, 'Quick access to Diamonds.', 1000),
      field('image', 'Image link, https:// (optional)', TextInputStyle.Short, false, 'https://…', 400));
  return interaction.showModal(modal);
}

async function onAddProductModal(interaction) {
  if (!isStaffOrAdmin(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  await interaction.deferReply({ flags: EPHEMERAL });
  const f = (id) => interaction.fields.getTextInputValue(id);
  let made;
  try {
    made = await receiver('shop_create_product', { title: f('title'), category: f('category'), variants: f('variants'), description: f('description'), image_url: f('image') });
  } catch (e) {
    return interaction.editReply(`❌ ${e.message}`);
  }
  let note = '';
  try {
    const r = await receiver('shop_sync', { product_ids: [made.product_id] });
    note = r.done?.length ? ' Its Discord channel is ready.' : r.failed?.length ? ' The channel could not be built, use **Build my shop** on the website.' : '';
  } catch { note = ' The channel could not be built, use **Build my shop** on the website.'; }
  await interaction.editReply(`✅ **${made.title}** is now on the website.${note}\nAdd keys or change the image in the website Inventory.`);
}

async function cmdPostShop(interaction) {
  if (!isStaffOrAdmin(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  await interaction.deferReply({ flags: EPHEMERAL });
  const category = interaction.options.getString('category') || undefined;
  const { products } = await receiver('shop_list', { category, limit: 40 });
  if (!products.length) return interaction.editReply('❌ No active products found.');
  for (const p of products) await interaction.channel.send(listing(p));
  await interaction.editReply(`✅ Posted ${products.length} product(s).`);
}

async function cmdRefreshListings(interaction) {
  if (!isStaffOrAdmin(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  await interaction.deferReply({ flags: EPHEMERAL });
  const msgs = await interaction.channel.messages.fetch({ limit: 100 });
  const mine = [...msgs.values()].filter((m) => m.author.id === client.user.id && m.components?.[0]?.components?.[0]?.customId?.startsWith('buy:'));
  const ids = mine.map((m) => m.components[0].components[0].customId.split(':')[1]);
  if (!ids.length) return interaction.editReply('No product posts found in the last 100 messages here.');
  const { products } = await receiver('shop_list', { ids, limit: 100 });
  const byId = new Map(products.map((p) => [p.id, p]));
  let n = 0;
  for (const m of mine) {
    const p = byId.get(m.components[0].components[0].customId.split(':')[1]);
    if (p) { await m.edit(listing(p)); n += 1; }
  }
  await interaction.editReply(`✅ Updated ${n} post(s).`);
}

async function onAutocomplete(interaction) {
  try {
    const q = interaction.options.getFocused();
    const { products } = await receiver('shop_list', { query: q, limit: 25 });
    await interaction.respond(products.map((p) => ({ name: `${p.title} · ${p.category}`.slice(0, 100), value: p.id })));
  } catch {
    await interaction.respond([]).catch(() => {});
  }
}

// Buy flow state lives in memory for 15 minutes (a restart just means "press Buy again").
const sessions = new Map();
const newSession = (data) => {
  const token = randomBytes(4).toString('hex');
  sessions.set(token, { ...data, exp: Date.now() + 15 * 60_000 });
  return token;
};
const getSession = (token, userId) => {
  for (const [k, v] of sessions) if (v.exp < Date.now()) sessions.delete(k);
  const s = sessions.get(token);
  return s && s.userId === userId ? s : null;
};
const EXPIRED = '⏱️ This purchase expired. Press **Buy** on the product again.';

async function startBuy(interaction, productId) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const info = await receiver('shop_product', { product_id: productId, discord_user_id: interaction.user.id });
  if (info.maintenance) return interaction.editReply('🛠️ The store is in maintenance. Please try again soon.');
  if (!info.linked) {
    const row = cfg.siteUrl ? new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Log in with Discord').setURL(`${cfg.siteUrl}/auth`)) : null;
    return interaction.editReply({
      content: '🔗 Log in to the Dinar Pay website with **this Discord account** first, then press **Buy** again.',
      components: row ? [row] : [],
    });
  }
  const options = info.product.variants.filter((v) => v.in_stock);
  if (!options.length) return interaction.editReply('❌ Sorry, this product is out of stock.');
  const token = newSession({ userId: interaction.user.id, product: info.product, methods: info.methods, wallet: info.wallet_balance_tnd, variantId: null, target: {} });
  const menu = new StringSelectMenuBuilder().setCustomId(`buy_var:${token}`).setPlaceholder('Choose an option')
    .addOptions(options.slice(0, 25).map((v) => ({ label: v.name.slice(0, 100), description: dt(v.price_tnd), value: v.id })));
  await interaction.editReply({ content: `**${info.product.title}** — choose what you want to buy:`, components: [new ActionRowBuilder().addComponents(menu)] });
}

const needsInputs = (schema) => !!(schema.requires_riot_id || (schema.regions ?? []).length || schema.requires_target || schema.optional_email || schema.optional_profile_link);

function inputModal(session, token) {
  const schema = session.product.input_schema ?? {};
  const modal = new ModalBuilder().setCustomId(`buy_in:${token}`).setTitle('Your account details');
  const add = (id, label, opts = {}) => modal.addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label.slice(0, 45)).setStyle(TextInputStyle.Short).setRequired(opts.required !== false).setMaxLength(opts.max ?? 100)
      .setPlaceholder((opts.placeholder ?? '').slice(0, 100))));
  if (schema.requires_riot_id) add('riot_id', 'Riot ID', { placeholder: 'Name#TAG', max: 40 });
  if ((schema.regions ?? []).length) add('region', 'Region', { placeholder: schema.regions.join(', '), max: 20 });
  if (schema.requires_target) add('target', 'Account or platform details', { placeholder: 'Where should we deliver it?', max: 300 });
  if (schema.optional_email) add('email', 'Email (optional)', { required: false, max: 120 });
  if (schema.optional_profile_link) add('profile_link', 'Profile link (optional)', { required: false, max: 300 });
  return modal;
}

function paymentStep(session, token) {
  const variant = session.product.variants.find((v) => v.id === session.variantId);
  const opts = [];
  if (session.wallet >= variant.price_tnd) opts.push({ label: 'Wallet balance', description: `You have ${dt(session.wallet)}`, value: 'wallet' });
  for (const m of session.methods) opts.push({ label: METHOD_LABEL[m], description: `Pay ${dt(variant.price_tnd)}`, value: m });
  if (!opts.length) return { content: '❌ No payment method is available right now. Please open a support ticket.', components: [] };
  const menu = new StringSelectMenuBuilder().setCustomId(`buy_pay:${token}`).setPlaceholder('How do you want to pay?').addOptions(opts);
  return { content: `**${session.product.title} — ${variant.name}** · ${dt(variant.price_tnd)}\nChoose a payment method:`, components: [new ActionRowBuilder().addComponents(menu)] };
}

async function onSelect(interaction) {
  const [action, token] = interaction.customId.split(':');
  const session = getSession(token, interaction.user.id);
  if (!session) return interaction.update({ content: EXPIRED, components: [] });
  if (action === 'buy_var') {
    session.variantId = interaction.values[0];
    if (needsInputs(session.product.input_schema ?? {})) return interaction.showModal(inputModal(session, token));
    return interaction.update(paymentStep(session, token));
  }
  if (action === 'buy_pay') {
    await interaction.deferUpdate();
    return placeOrder(interaction, session, token, interaction.values[0]);
  }
  return undefined;
}

async function onBuyModal(interaction) {
  const token = interaction.customId.split(':')[1];
  const session = getSession(token, interaction.user.id);
  if (!session) return interaction.reply({ content: EXPIRED, flags: EPHEMERAL });
  const schema = session.product.input_schema ?? {};
  const get = (k) => { try { return interaction.fields.getTextInputValue(k).trim(); } catch { return ''; } };
  const target = {};
  if (schema.requires_riot_id) {
    const riot = get('riot_id');
    if (!/^[a-zA-Z0-9 ]{3,16}#[a-zA-Z0-9]{3,5}$/.test(riot)) return interaction.reply({ content: '❌ Invalid Riot ID. Use the format `Name#TAG`. Press **Buy** to try again.', flags: EPHEMERAL });
    target.riot_id = riot;
  }
  if ((schema.regions ?? []).length) {
    const region = schema.regions.find((r) => r.toLowerCase() === get('region').toLowerCase());
    if (!region) return interaction.reply({ content: `❌ Region must be one of: ${schema.regions.join(', ')}. Press **Buy** to try again.`, flags: EPHEMERAL });
    target.region = region;
  }
  if (schema.requires_target) {
    if (get('target').length < 3) return interaction.reply({ content: '❌ Please fill in the account details. Press **Buy** to try again.', flags: EPHEMERAL });
    target.target = get('target');
  }
  if (get('email')) target.email = get('email');
  if (get('profile_link')) target.profile_link = get('profile_link');
  session.target = target;
  const step = paymentStep(session, token);
  if (interaction.isFromMessage()) return interaction.update(step);
  return interaction.reply({ ...step, flags: EPHEMERAL });
}

async function placeOrder(interaction, session, token, method) {
  const variant = session.product.variants.find((v) => v.id === session.variantId);
  try {
    const r = await receiver('shop_order', { discord_user_id: interaction.user.id, variant_id: session.variantId, target: session.target, method });
    sessions.delete(token);

    // The website bridge creates the private ticket channel a moment after the order exists.
    let channelId = null;
    for (let i = 0; i < 10 && !channelId; i += 1) {
      channelId = (await receiver('shop_channel', { ticket_id: r.ticket_id }).catch(() => ({}))).channel_id;
      if (!channelId) await new Promise((res) => setTimeout(res, 1000));
    }
    const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;

    const embed = new EmbedBuilder().setColor(method === 'wallet' ? 0x10b981 : BRAND)
      .setTitle(method === 'wallet' ? `✅ Order #${r.order_number} paid` : `🧾 Order #${r.order_number} created`)
      .addFields({ name: 'Item', value: `${session.product.title} — ${variant.name}`, inline: true }, { name: 'Total', value: dt(r.total_tnd), inline: true });
    if (method === 'wallet') {
      embed.setDescription('Paid from your wallet. Staff will deliver it in your ticket, or you can see it in **Dashboard → Orders** on the website.');
    } else {
      embed.addFields({ name: `Pay with ${METHOD_LABEL[method]}`, value: `\`${r.destination ?? '—'}\``, inline: false })
        .setDescription(`1. Send exactly **${dt(r.total_tnd)}**.\n2. Go to your ticket${channel ? ` ${channel}` : ''}.\n3. Upload the payment **screenshot** there, then press **Submit as payment proof** and type the transaction reference.\n\nStaff will check it and approve.`);
    }
    const components = channel ? [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Open my ticket').setURL(`https://discord.com/channels/${cfg.guildId}/${channel.id}`))] : [];
    await interaction.editReply({ content: '', embeds: [embed], components });

    if (channel) {
      const msg = new EmbedBuilder().setColor(embed.data.color).setTitle(`Order #${r.order_number}`).addFields(...embed.data.fields);
      if (method === 'wallet') msg.setDescription('Paid with the customer wallet. Staff: please deliver this order (`/deliver`).');
      else msg.setDescription(`<@${interaction.user.id}> pay **${dt(r.total_tnd)}** to the number above, then **upload your payment screenshot in this channel**.`);
      await channel.send({ content: `<@${interaction.user.id}>`, embeds: [msg], allowedMentions: { users: [interaction.user.id] } }).catch(() => {});
    }
  } catch (e) {
    await interaction.editReply({ content: errText(e), embeds: [], components: [] });
  }
}

// A customer posts a screenshot in their order ticket -> offer to submit it as the payment proof.
async function offerProof(message) {
  const img = [...message.attachments.values()].find((a) => (a.contentType ?? '').startsWith('image/'));
  if (!img) return;
  const { order } = await receiver('shop_channel_order', { channel_id: message.channel.id });
  if (!order || order.status !== 'pending_payment' || order.payment_method === 'wallet' || order.owner_discord_id !== message.author.id) return;
  const embed = new EmbedBuilder().setColor(BRAND).setTitle(`Payment proof for order #${order.order_number}`)
    .setDescription(`Total to pay: **${dt(order.total_tnd)}**\nIs this your payment screenshot? Press the button and type the transaction reference.`)
    .setImage(img.url);
  await message.reply({
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`proof:${order.order_id}`).setLabel('Submit as payment proof').setStyle(ButtonStyle.Success))],
    allowedMentions: { repliedUser: false },
  });
}

function proofModal(orderId) {
  return new ModalBuilder().setCustomId(`proof_modal:${orderId}`).setTitle('Payment reference')
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('reference').setLabel('Transaction reference / ID').setStyle(TextInputStyle.Short)
        .setRequired(true).setMinLength(4).setMaxLength(60).setPlaceholder('The number shown in your payment receipt')));
}

async function onProofModal(interaction) {
  const orderId = interaction.customId.split(':')[1];
  await interaction.deferUpdate();
  const imageUrl = interaction.message?.embeds?.[0]?.image?.url;
  try {
    const r = await receiver('shop_proof', {
      discord_user_id: interaction.user.id, order_id: orderId, reference: interaction.fields.getTextInputValue('reference').trim(), image_url: imageUrl,
    });
    const embed = new EmbedBuilder().setColor(0x10b981).setTitle(`✅ Payment proof sent for order #${r.order_number}`)
      .setDescription('Our staff is checking your payment now. You will be notified here and on the website.');
    if (imageUrl) embed.setImage(imageUrl);
    await interaction.message.edit({ embeds: [embed], components: [] });
  } catch (e) {
    await interaction.followUp({ content: errText(e), flags: EPHEMERAL }).catch(() => {});
  }
}

// ---------------------------------------------------------------- order / top-up verification buttons
async function finishDecision(interaction, color, text) {
  const base = interaction.message.embeds[0];
  const embed = base ? EmbedBuilder.from(base) : new EmbedBuilder();
  embed.setColor(color).setFooter({ text });
  await interaction.message.edit({ embeds: [embed], components: [] });
}

async function handleDecision(interaction, kind, decision, id, reason) {
  const staffOk = isStaff(interaction.member);
  if (!staffOk) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
  try {
    if (kind === 'order') {
      const r = await receiver('order_decision', { discord_user_id: interaction.user.id, order_id: id, decision, reason });
      await finishDecision(interaction, decision === 'approve' ? 0x10b981 : 0xf43f5e,
        `${decision === 'approve' ? `Approved (${r.status})` : 'Rejected'} by ${interaction.member.displayName}`);
    } else {
      const r = await receiver('topup_decision', { discord_user_id: interaction.user.id, tx_id: id, decision });
      await finishDecision(interaction, decision === 'approve' ? 0x10b981 : 0xf43f5e,
        `${decision === 'approve' ? `Approved · ${tnd(r.amount_tnd)} credited` : 'Rejected'} by ${interaction.member.displayName}`);
    }
  } catch (e) {
    await interaction.followUp({ content: errText(e), flags: EPHEMERAL }).catch(() => {});
  }
}

async function onButton(interaction) {
  const [action, arg] = interaction.customId.split(':');
  switch (action) {
    case 'ticket_open': return openTicket(interaction, arg);
    case 'ticket_close': return closeTicket(interaction);
    case 'buy': return startBuy(interaction, arg);
    case 'proof': return interaction.showModal(proofModal(arg));
    case 'order_approve':
    case 'topup_approve':
      await interaction.deferUpdate();
      return handleDecision(interaction, action.startsWith('order') ? 'order' : 'topup', 'approve', arg);
    case 'topup_reject':
      await interaction.deferUpdate();
      return handleDecision(interaction, 'topup', 'reject', arg);
    case 'order_reject': {
      if (!isStaff(interaction.member)) return interaction.reply({ content: '⛔ Staff only.', flags: EPHEMERAL });
      const modal = new ModalBuilder().setCustomId(`order_reject_modal:${arg}`).setTitle('Reject payment')
        .addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('reason').setLabel('Reason shown to the customer').setStyle(TextInputStyle.Paragraph)
            .setRequired(true).setMaxLength(300).setPlaceholder('e.g. Reference not found in our D17 history')));
      return interaction.showModal(modal);
    }
    default: return undefined;
  }
}

async function onModal(interaction) {
  const [action, arg] = interaction.customId.split(':');
  if (action === 'buy_in') return onBuyModal(interaction);
  if (action === 'add_product_modal') return onAddProductModal(interaction);
  if (action === 'proof_modal') return onProofModal(interaction);
  if (action !== 'order_reject_modal') return;
  await interaction.deferUpdate();
  return handleDecision(interaction, 'order', 'reject', arg, interaction.fields.getTextInputValue('reason'));
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      switch (interaction.commandName) {
        case 'setup-panel': return await postPanel(interaction);
        case 'balance': return await cmdBalance(interaction);
        case 'deliver': return await cmdDeliver(interaction);
        case 'close': return await closeTicket(interaction);
        case 'add-product': return await cmdAddProduct(interaction);
        case 'post-product': return await cmdPostProduct(interaction);
        case 'post-shop': return await cmdPostShop(interaction);
        case 'refresh-listings': return await cmdRefreshListings(interaction);
        default: return undefined;
      }
    }
    if (interaction.isAutocomplete()) return await onAutocomplete(interaction);
    if (interaction.isStringSelectMenu()) return await onSelect(interaction);
    if (interaction.isButton()) return await onButton(interaction);
    if (interaction.isModalSubmit()) return await onModal(interaction);
  } catch (e) {
    console.error('Interaction error', e);
    const msg = { content: errText(e), flags: EPHEMERAL };
    if (interaction.deferred || interaction.replied) await interaction.followUp(msg).catch(() => {});
    else await interaction.reply(msg).catch(() => {});
  }
  return undefined;
});

// ---------------------------------------------------------------- live Discord -> Web relay
client.on(Events.MessageCreate, async (message) => {
  try {
    if (!message.guild || message.author.bot || message.system) return;          // loop prevention: ignore bots
    if (message.channel.parentId !== cfg.ticketsCategory) return;
    const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
    const staff = isStaff(member);                                                 // sender_type = admin | discord
    await receiver('relay_message', {
      channel_id: message.channel.id,
      discord_message_id: message.id,                                              // idempotency key
      is_staff: staff,
      author: {
        id: message.author.id,
        name: member?.displayName ?? message.author.globalName ?? message.author.username,
        avatar: message.author.displayAvatarURL({ extension: 'png', size: 128 }),
      },
      content: message.content,
      attachments: [...message.attachments.values()].map((a) => ({ url: a.url, content_type: a.contentType, name: a.name })),
    });
  } catch (e) {
    console.error(`Relay failed for message ${message.id}:`, e.message);
  }
  try {
    if (message.guild && !message.author.bot && message.channel.parentId === cfg.ticketsCategory) await offerProof(message);
  } catch (e) {
    console.error(`Proof offer failed for message ${message.id}:`, e.message);
  }
});

process.on('unhandledRejection', (e) => console.error('Unhandled rejection', e));
process.on('SIGTERM', () => client.destroy());
client.login(cfg.token);
