// Community features: announcements, self-assign role panels, customer / VIP roles, welcome message,
// moderation and ticket helpers. Plugged into index.js with registerCommunity().
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, Events, PermissionFlagsBits, SlashCommandBuilder,
} from 'discord.js';

const P = PermissionFlagsBits;
const VIP_ENV = { Iron: 'VIP_ROLE_IRON', Gold: 'VIP_ROLE_GOLD', Ascendant: 'VIP_ROLE_ASCENDANT', Radiant: 'VIP_ROLE_RADIANT' };
const DANGEROUS = P.Administrator | P.ManageGuild | P.ManageRoles | P.ManageChannels | P.BanMembers | P.KickMembers | P.ManageMessages | P.MentionEveryone;

export const communityCommands = [
  new SlashCommandBuilder().setName('announce').setDescription('Post an announcement (staff)')
    .setDefaultMemberPermissions(P.ManageMessages)
    .addStringOption((o) => o.setName('title').setDescription('Headline').setRequired(true).setMaxLength(200))
    .addStringOption((o) => o.setName('message').setDescription('Text. Use \\n for a new line').setRequired(true).setMaxLength(3500))
    .addChannelOption((o) => o.setName('channel').setDescription('Where to post (default: this channel)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption((o) => o.setName('ping').setDescription('Who to notify').addChoices(
      { name: 'Nobody', value: 'none' }, { name: '@everyone', value: 'everyone' }, { name: '@here', value: 'here' }))
    .addRoleOption((o) => o.setName('ping_role').setDescription('Ping this role instead'))
    .addStringOption((o) => o.setName('image_url').setDescription('Optional image link (https://...)')),
  new SlashCommandBuilder().setName('role-panel').setDescription('Post a panel where members pick their own roles (admin)')
    .setDefaultMemberPermissions(P.Administrator)
    .addStringOption((o) => o.setName('title').setDescription('Panel title').setRequired(true).setMaxLength(100))
    .addRoleOption((o) => o.setName('role1').setDescription('Role 1').setRequired(true))
    .addRoleOption((o) => o.setName('role2').setDescription('Role 2'))
    .addRoleOption((o) => o.setName('role3').setDescription('Role 3'))
    .addRoleOption((o) => o.setName('role4').setDescription('Role 4'))
    .addRoleOption((o) => o.setName('role5').setDescription('Role 5')),
  new SlashCommandBuilder().setName('verify').setDescription('Get your Customer and VIP roles after linking Discord on the website'),
  new SlashCommandBuilder().setName('kick').setDescription('Kick a member (staff)').setDefaultMemberPermissions(P.KickMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(300)),
  new SlashCommandBuilder().setName('ban').setDescription('Ban a member (staff)').setDefaultMemberPermissions(P.BanMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(300)),
  new SlashCommandBuilder().setName('timeout').setDescription('Mute a member for some minutes (staff)').setDefaultMemberPermissions(P.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption((o) => o.setName('minutes').setDescription('1 to 40320 (28 days). Use 0 to remove').setRequired(true).setMinValue(0).setMaxValue(40320))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(300)),
  new SlashCommandBuilder().setName('clear').setDescription('Delete the last messages in this channel (staff)').setDefaultMemberPermissions(P.ManageMessages)
    .addIntegerOption((o) => o.setName('amount').setDescription('1 to 100').setRequired(true).setMinValue(1).setMaxValue(100)),
  new SlashCommandBuilder().setName('add').setDescription('Add a person to this ticket (staff)')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)),
  new SlashCommandBuilder().setName('remove').setDescription('Remove a person from this ticket (staff)')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)),
  new SlashCommandBuilder().setName('help').setDescription('Show what this bot can do'),
].map((c) => c.toJSON());

export function registerCommunity({ client, receiver, cfg, isStaff, errText, EPHEMERAL, BRAND }) {
  const env = (k) => process.env[k] || '';
  // Settings saved in the website admin panel win over .env values (refreshed every 30 s).
  let conf = {}; let confAt = 0;
  const DB_KEYS = { WELCOME_CHANNEL_ID: 'welcome_channel_id', AUTO_ROLE_ID: 'auto_role_id', CUSTOMER_ROLE_ID: 'customer_role_id',
    VIP_ROLE_IRON: 'vip_role_iron', VIP_ROLE_GOLD: 'vip_role_gold', VIP_ROLE_ASCENDANT: 'vip_role_ascendant', VIP_ROLE_RADIANT: 'vip_role_radiant' };
  const setting = (k) => conf[DB_KEYS[k]] || env(k);
  async function loadConf() {
    if (Date.now() - confAt < 30_000) return;
    confAt = Date.now();
    try { conf = (await receiver('bot_config')).config ?? {}; } catch { /* keep the last known settings */ }
  }
  const say = (i, content) => (i.deferred || i.replied ? i.editReply({ content }) : i.reply({ content, flags: EPHEMERAL }));
  const staffOk = (m) => isStaff(m) || m?.permissions?.has(P.Administrator);
  const safeRole = (role) => role && !role.managed && role.id !== role.guild.id && !role.permissions.any(DANGEROUS);

  // ------------------------------------------------ customer + VIP roles
  async function syncRoles(member) {
    await loadConf();
    const r = await receiver('balance', { discord_user_id: member.id });
    if (!r.linked) return { linked: false };
    const give = [];
    if (setting('CUSTOMER_ROLE_ID')) give.push(setting('CUSTOMER_ROLE_ID'));
    const vipId = setting(VIP_ENV[r.vip_tier] ?? '');
    if (vipId) give.push(vipId);
    const otherVip = Object.values(VIP_ENV).map(setting).filter((id) => id && id !== vipId);
    if (otherVip.length) await member.roles.remove(otherVip, 'Dinar Pay VIP sync').catch(() => {});
    if (give.length) await member.roles.add(give, 'Dinar Pay account linked').catch((e) => { throw new Error('I cannot give that role. Move my bot role above the Customer / VIP roles in Server Settings → Roles.'); });
    return { linked: true, tier: r.vip_tier, gave: give.length };
  }

  // ------------------------------------------------ welcome + auto role
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      if (member.guild.id !== cfg.guildId || member.user.bot) return;
      await loadConf();
      if (setting('AUTO_ROLE_ID')) await member.roles.add(setting('AUTO_ROLE_ID'), 'Auto role').catch(() => {});
      await syncRoles(member).catch(() => {});
      const ch = setting('WELCOME_CHANNEL_ID') && (await member.guild.channels.fetch(setting('WELCOME_CHANNEL_ID')).catch(() => null));
      if (!ch) return;
      const custom = (conf.welcome_message || '').replace(/\{user\}/g, `<@${member.id}>`).replace(/\{server\}/g, member.guild.name).replace(/\\n/g, '\n').trim();
      const embed = new EmbedBuilder().setColor(BRAND).setTitle(`Welcome to ${member.guild.name}!`)
        .setDescription(custom || `Hi <@${member.id}> 👋\n• Need help? Open a ticket in the support channel.\n• Link your Discord on the website${cfg.siteUrl ? ` (${cfg.siteUrl})` : ''}, then type **/verify** to get your Customer role.`)
        .setThumbnail(member.user.displayAvatarURL());
      await ch.send({ content: `<@${member.id}>`, embeds: [embed], allowedMentions: { users: [member.id] } });
    } catch (e) { console.error('Welcome failed', e.message); }
  });

  // ------------------------------------------------ handlers
  const handlers = {
    async verify(i) {
      await i.deferReply({ flags: EPHEMERAL });
      const r = await syncRoles(i.member);
      if (!r.linked) {
        return i.editReply(`Your Discord is not linked yet. ${cfg.siteUrl ? `Log in at ${cfg.siteUrl}/auth with Discord` : 'Log in on the website with Discord'}, then type /verify again.`);
      }
      return i.editReply(`✅ Done. VIP tier: **${r.tier}**${r.gave ? ' — your roles were updated.' : '. (No Customer/VIP roles are set up by the admin yet.)'}`);
    },

    async announce(i) {
      if (!staffOk(i.member) && !i.memberPermissions.has(P.ManageMessages)) return say(i, '⛔ Staff only.');
      await i.deferReply({ flags: EPHEMERAL });
      const channel = i.options.getChannel('channel') ?? i.channel;
      const ping = i.options.getString('ping') ?? 'none';
      const role = i.options.getRole('ping_role');
      const image = i.options.getString('image_url');
      const embed = new EmbedBuilder().setColor(BRAND).setTitle(i.options.getString('title', true))
        .setDescription(i.options.getString('message', true).replace(/\\n/g, '\n')).setTimestamp()
        .setFooter({ text: i.member.displayName });
      if (image && /^https:\/\//i.test(image)) embed.setImage(image);
      let content; const allowed = { parse: [] };
      if (role) { content = `<@&${role.id}>`; allowed.roles = [role.id]; }
      else if (ping === 'everyone' || ping === 'here') { content = `@${ping}`; allowed.parse = ['everyone']; }
      await channel.send({ content, embeds: [embed], allowedMentions: allowed });
      return i.editReply(`✅ Announcement posted in ${channel}.`);
    },

    async 'role-panel'(i) {
      await i.deferReply({ flags: EPHEMERAL });
      const roles = [1, 2, 3, 4, 5].map((n) => i.options.getRole(`role${n}`)).filter(Boolean);
      const bad = roles.find((r) => !safeRole(r));
      if (bad) return i.editReply(`❌ **${bad.name}** cannot be used: members must not be able to give themselves admin/moderation roles (or bot roles).`);
      const embed = new EmbedBuilder().setColor(BRAND).setTitle(i.options.getString('title', true))
        .setDescription('Press a button to get or remove a role.\n\n' + roles.map((r) => `• <@&${r.id}>`).join('\n'));
      const row = new ActionRowBuilder().addComponents(roles.map((r) =>
        new ButtonBuilder().setCustomId(`role:${r.id}`).setLabel(r.name.slice(0, 80)).setStyle(ButtonStyle.Secondary)));
      await i.channel.send({ embeds: [embed], components: [row] });
      return i.editReply('✅ Role panel posted.');
    },

    async kick(i) {
      await i.deferReply({ flags: EPHEMERAL });
      const m = await i.guild.members.fetch(i.options.getUser('user', true).id).catch(() => null);
      if (!m || !m.kickable) return i.editReply('❌ I cannot kick this member (not found, or their role is above mine).');
      await m.kick(i.options.getString('reason') ?? `By ${i.user.tag}`);
      return i.editReply(`✅ Kicked **${m.user.tag}**.`);
    },
    async ban(i) {
      await i.deferReply({ flags: EPHEMERAL });
      const user = i.options.getUser('user', true);
      const m = await i.guild.members.fetch(user.id).catch(() => null);
      if (m && !m.bannable) return i.editReply('❌ I cannot ban this member (their role is above mine).');
      await i.guild.members.ban(user.id, { reason: i.options.getString('reason') ?? `By ${i.user.tag}` });
      return i.editReply(`✅ Banned **${user.tag}**.`);
    },
    async timeout(i) {
      await i.deferReply({ flags: EPHEMERAL });
      const m = await i.guild.members.fetch(i.options.getUser('user', true).id).catch(() => null);
      if (!m || !m.moderatable) return i.editReply('❌ I cannot timeout this member (not found, or their role is above mine).');
      const min = i.options.getInteger('minutes', true);
      await m.timeout(min ? min * 60_000 : null, i.options.getString('reason') ?? `By ${i.user.tag}`);
      return i.editReply(min ? `✅ **${m.user.tag}** is muted for ${min} minute(s).` : `✅ Timeout removed for **${m.user.tag}**.`);
    },
    async clear(i) {
      await i.deferReply({ flags: EPHEMERAL });
      if (i.channel.parentId === cfg.ticketsCategory) return i.editReply('❌ Not allowed in ticket channels: they are saved in transcripts.');
      const done = await i.channel.bulkDelete(i.options.getInteger('amount', true), true);
      return i.editReply(`🧹 Deleted ${done.size} message(s). (Discord cannot bulk-delete messages older than 14 days.)`);
    },

    async add(i) { return ticketAccess(i, true); },
    async remove(i) { return ticketAccess(i, false); },

    async help(i) {
      const embed = new EmbedBuilder().setColor(BRAND).setTitle('Dinar Pay bot').setDescription([
        '**Everyone**', '`/verify` get your Customer / VIP roles · `/balance` wallet and orders · `/close` close your ticket', '',
        '**Staff**', '`/announce` · `/post-product` · `/post-shop` · `/refresh-listings` · `/deliver` · `/add` · `/remove`',
        '`/kick` · `/ban` · `/timeout` · `/clear`', '',
        '**Admin**', '`/setup-panel` ticket panel · `/role-panel` self-assign roles',
      ].join('\n'));
      return i.reply({ embeds: [embed], flags: EPHEMERAL });
    },
  };

  async function ticketAccess(i, allow) {
    if (!staffOk(i.member)) return say(i, '⛔ Staff only.');
    if (i.channel?.parentId !== cfg.ticketsCategory) return say(i, '❌ Use this inside a ticket channel.');
    await i.deferReply({ flags: EPHEMERAL });
    const user = i.options.getUser('user', true);
    if (allow) {
      await i.channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
      await i.channel.send({ content: `➕ <@${user.id}> was added to this ticket by ${i.member.displayName}.`, allowedMentions: { users: [user.id] } });
    } else {
      await i.channel.permissionOverwrites.delete(user.id);
      await i.channel.send(`➖ ${user.username} was removed from this ticket by ${i.member.displayName}.`);
    }
    return i.editReply('✅ Done.');
  }

  client.on(Events.InteractionCreate, async (i) => {
    try {
      if (i.isChatInputCommand() && handlers[i.commandName] && i.guildId === cfg.guildId) {
        // Discord already hides moderation commands from non-permitted members; double check on our side.
        const needs = { kick: P.KickMembers, ban: P.BanMembers, timeout: P.ModerateMembers, clear: P.ManageMessages };
        if (needs[i.commandName] && !i.memberPermissions.has(needs[i.commandName]) && !staffOk(i.member)) return await say(i, '⛔ You do not have permission.');
        return await handlers[i.commandName](i);
      }
      if (i.isButton() && i.customId.startsWith('role:')) {
        const role = i.guild.roles.cache.get(i.customId.split(':')[1]);
        if (!safeRole(role)) return await i.reply({ content: '❌ This role is no longer available.', flags: EPHEMERAL });
        const has = i.member.roles.cache.has(role.id);
        await (has ? i.member.roles.remove(role, 'Role panel') : i.member.roles.add(role, 'Role panel'));
        return await i.reply({ content: has ? `➖ Removed **${role.name}**.` : `➕ You now have **${role.name}**.`, flags: EPHEMERAL });
      }
    } catch (e) {
      console.error('Community interaction error', e);
      const text = e?.code === 50013 ? '❌ I am missing permission. Move my bot role higher in Server Settings → Roles.' : errText(e);
      await say(i, text).catch(() => {});
    }
    return undefined;
  });
}
