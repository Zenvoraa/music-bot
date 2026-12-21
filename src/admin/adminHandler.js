const { Markup } = require('telegraf');
const { createAdminAuthMiddleware } = require('../bot/middleware/adminAuth');
const { buildAdminDashboardKeyboard, buildAdminBackKeyboard } = require('../bot/keyboards/adminKeyboard');
const { escapeHtml, formatBytes } = require('../utils/text');
const { SETTING_KEYS, AUDIO_QUALITIES } = require('../config/constants');
const { logger } = require('../utils/logger');

async function renderOrEdit(ctx, text, extra = {}) {
  const opts = { parse_mode: 'HTML', ...extra };
  if (ctx.callbackQuery) {
    try {
      await ctx.editMessageText(text, opts);
      return;
    } catch {
      // Fall back to reply if message cannot be edited
    }
  }
  await ctx.reply(text, opts);
}

function registerAdminHandlers(bot, deps) {
  const { adminService, repos, sessionStore } = deps;
  const adminOnly = createAdminAuthMiddleware(deps);

  bot.action('adm:home', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    sessionStore.clearStep(ctx.from.id);
    await renderOrEdit(
      ctx,
      '🛡 <b>Admin Control Panel</b>\n\nSelect a management section below:',
      buildAdminDashboardKeyboard()
    );
  });

  // 1. Bot Statistics
  bot.action('adm:stats', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    const s = adminService.getBotStatistics();

    let text = '📊 <b>Bot Statistics</b>\n\n';
    text += `👥 <b>Users:</b> ${s.users.total} total • ${s.users.active24h} active (24h) • ${s.users.active30d} active (30d) • ${s.users.blocked} blocked\n\n`;
    text += `🔍 <b>Searches:</b> ${s.searches.total} total • ${s.searches.today} today • ${s.searches.month} (30d)\n`;
    text += `⬇️ <b>Downloads:</b> ${s.downloads.success} success • ${s.downloads.failed} failed • ${s.downloads.todaySuccess} today • ${s.downloads.monthSuccess} (30d)\n`;
    text += `🎙️ <b>Recognized Songs:</b> ${s.recognitions.success} / ${s.recognitions.total} total • ${s.recognitions.todaySuccess} today\n\n`;

    if (s.downloads.topTracks.length > 0) {
      text += '🏆 <b>Most Popular Songs:</b>\n';
      s.downloads.topTracks.slice(0, 5).forEach((t, idx) => {
        text += `${idx + 1}. ${escapeHtml(t.title)} — ${escapeHtml(t.artist)} (${t.downloads}x)\n`;
      });
    } else {
      text += '🏆 <b>Most Popular Songs:</b> No downloads yet.';
    }

    await renderOrEdit(ctx, text, buildAdminBackKeyboard());
  });

  // 2. User Management
  const showUsersPage = async (ctx, page = 0) => {
    const limit = 6;
    const { rows, total } = adminService.listUsers(page, limit);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    let text = `👥 <b>User Management</b>\nTotal Users: <b>${total}</b> (Page ${page + 1}/${totalPages})\n\nTap a user to inspect or search by Telegram ID:`;

    const kbRows = rows.map((u) => {
      const label = `${u.is_blocked ? '🚫' : '👤'} ${u.first_name || 'User'} (${u.username ? '@' + u.username : u.telegram_id})`;
      return [Markup.button.callback(label.slice(0, 48), `adm:user:${u.telegram_id}`)];
    });

    const nav = [];
    if (page > 0) nav.push(Markup.button.callback('⬅️ Prev', `adm:users:${page - 1}`));
    if (page < totalPages - 1) nav.push(Markup.button.callback('➡️ Next', `adm:users:${page + 1}`));
    if (nav.length) kbRows.push(nav);

    kbRows.push([Markup.button.callback('🔎 Search User by Telegram ID', 'adm:user_search')]);
    kbRows.push([Markup.button.callback('⬅️ Back to Admin Panel', 'adm:home')]);

    await renderOrEdit(ctx, text, Markup.inlineKeyboard(kbRows));
  };

  bot.action(/^adm:users:(\d+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showUsersPage(ctx, Number(ctx.match[1]));
  });

  bot.action('adm:user_search', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    sessionStore.setStep(ctx.from.id, 'admin_user_search');
    await renderOrEdit(
      ctx,
      '🔎 Send the numeric <b>Telegram User ID</b> you want to inspect:',
      buildAdminBackKeyboard('adm:users:0')
    );
  });

  const showUserDetail = async (ctx, targetId) => {
    const info = adminService.getUserDetails(targetId);
    if (info.error) {
      await renderOrEdit(ctx, `⚠️ ${escapeHtml(info.error)}`, buildAdminBackKeyboard('adm:users:0'));
      return;
    }

    const u = info.user;
    let text = `👤 <b>User Details</b>\n\n`;
    text += `• <b>ID:</b> <code>${u.telegram_id}</code>\n`;
    text += `• <b>Name:</b> ${escapeHtml([u.first_name, u.last_name].filter(Boolean).join(' ') || 'N/A')}\n`;
    text += `• <b>Username:</b> ${u.username ? '@' + escapeHtml(u.username) : 'N/A'}\n`;
    text += `• <b>Role:</b> ${info.isAdmin ? '🛡 Admin' : 'Regular User'}\n`;
    text += `• <b>Status:</b> ${info.isBlocked ? '🚫 Blocked' : '✅ Active'}\n`;
    text += `• <b>Searches:</b> ${info.searches}\n`;
    text += `• <b>Downloads:</b> ${info.downloadsOk} ok / ${info.downloadsFailed} failed\n`;
    text += `• <b>Recognitions:</b> ${info.recognitions}\n`;
    text += `• <b>Joined:</b> ${escapeHtml(u.created_at)}\n`;
    text += `• <b>Last Active:</b> ${escapeHtml(u.last_active_at)}`;

    const buttons = [];
    if (!info.isAdmin) {
      if (info.isBlocked) {
        buttons.push([Markup.button.callback('✅ Unblock User', `adm:unblock:${u.telegram_id}`)]);
      } else {
        buttons.push([Markup.button.callback('🚫 Block User', `adm:block:${u.telegram_id}`)]);
      }
    }
    buttons.push([Markup.button.callback('⬅️ Back to Users', 'adm:users:0')]);

    await renderOrEdit(ctx, text, Markup.inlineKeyboard(buttons));
  };

  bot.action(/^adm:user:(\d+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showUserDetail(ctx, ctx.match[1]);
  });

  bot.action(/^adm:block:(\d+)$/, adminOnly, async (ctx) => {
    const res = adminService.blockUser(ctx.match[1], ctx.from.id);
    if (!res.ok) {
      await ctx.answerCbQuery(res.error, { show_alert: true });
      return;
    }
    await ctx.answerCbQuery('User blocked.');
    await showUserDetail(ctx, ctx.match[1]);
  });

  bot.action(/^adm:unblock:(\d+)$/, adminOnly, async (ctx) => {
    adminService.unblockUser(ctx.match[1]);
    await ctx.answerCbQuery('User unblocked.');
    await showUserDetail(ctx, ctx.match[1]);
  });

  // 3. Mandatory Channel Membership Settings
  const showChannelsMenu = async (ctx) => {
    const { enabled, channels } = adminService.getChannelSettings();
    let text = '📢 <b>Channel Membership Settings</b>\n\n';
    text += `Status: <b>${enabled ? '🟢 ENABLED' : '⚪ DISABLED (Default)'}</b>\n`;
    text += `Configured Channels: <b>${channels.length}</b>\n\n`;

    if (channels.length > 0) {
      channels.forEach((ch, idx) => {
        text += `${idx + 1}. <b>${escapeHtml(ch.channel_title || ch.channel_id)}</b> (<code>${escapeHtml(ch.channel_id)}</code>)\n`;
      });
    } else {
      text += '<i>No channels configured.</i>\n';
    }

    text += '\n<i>Note: The bot must be an administrator in each required channel to verify user membership. Admins always bypass this check.</i>';

    const kbRows = [
      [
        Markup.button.callback(
          enabled ? '🔴 Disable Force Subscription' : '🟢 Enable Force Subscription',
          'adm:ch_toggle'
        )
      ],
      [
        Markup.button.callback('➕ Add Channel', 'adm:ch_add'),
        Markup.button.callback('🩺 Check Channel Config', 'adm:ch_verify')
      ]
    ];

    for (const ch of channels) {
      kbRows.push([
        Markup.button.callback(
          `🗑 Remove ${ch.channel_title || ch.channel_id}`.slice(0, 44),
          `adm:ch_del:${ch.id}`
        )
      ]);
    }

    kbRows.push([Markup.button.callback('⬅️ Back to Admin Panel', 'adm:home')]);
    await renderOrEdit(ctx, text, Markup.inlineKeyboard(kbRows));
  };

  bot.action('adm:channels', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showChannelsMenu(ctx);
  });

  bot.action('adm:ch_toggle', adminOnly, async (ctx) => {
    const current = adminService.getChannelSettings();
    if (!current.enabled && current.channels.length === 0) {
      await ctx.answerCbQuery('Add at least one channel before enabling force subscription.', { show_alert: true });
      return;
    }
    adminService.setForceSubEnabled(!current.enabled);
    await ctx.answerCbQuery(`Force subscription ${!current.enabled ? 'enabled' : 'disabled'}.`);
    await showChannelsMenu(ctx);
  });

  bot.action('adm:ch_add', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    sessionStore.setStep(ctx.from.id, 'admin_add_channel');
    await renderOrEdit(
      ctx,
      '➕ <b>Add Required Channel</b>\n\nSend the channel <code>@username</code>, <code>https://t.me/username</code>, or numeric ID (<code>-100...</code>).\n\nMake sure the bot is already added as an administrator in that channel.',
      buildAdminBackKeyboard('adm:channels')
    );
  });

  bot.action(/^adm:ch_del:(\d+)$/, adminOnly, async (ctx) => {
    adminService.removeChannel(ctx.match[1]);
    await ctx.answerCbQuery('Channel removed.');
    await showChannelsMenu(ctx);
  });

  bot.action('adm:ch_verify', adminOnly, async (ctx) => {
    await ctx.answerCbQuery('Checking channels...');
    const results = await adminService.verifyChannelsConfig(ctx.telegram);
    if (!results.length) {
      await renderOrEdit(ctx, 'ℹ️ No channels configured to check.', buildAdminBackKeyboard('adm:channels'));
      return;
    }

    let text = '🩺 <b>Channel Configuration Check</b>\n\n';
    for (const r of results) {
      text += `${r.ok ? '✅' : '❌'} <b>${escapeHtml(r.channel.channel_title || r.channel.channel_id)}</b>\n`;
      text += `   ${escapeHtml(r.message)}\n`;
    }
    await renderOrEdit(ctx, text, buildAdminBackKeyboard('adm:channels'));
  });

  // 4. Music & Recognition API Management
  const showApisMenu = async (ctx) => {
    const providers = adminService.listProviders();
    let text = '🔌 <b>Music &amp; Recognition API Management</b>\n\nSelect a provider to configure keys, priority, or test connectivity:';

    const kbRows = providers.map((p) => {
      const icon = p.enabled ? (p.configured ? '🟢' : '🟡') : '⚪';
      const typeTag = p.provider_type === 'music' ? '🎵' : '🎙️';
      const label = `${icon} ${typeTag} ${p.display_name} [P${p.priority}]`;
      return [Markup.button.callback(label.slice(0, 50), `adm:api:${p.name}`)];
    });

    kbRows.push([Markup.button.callback('⬅️ Back to Admin Panel', 'adm:home')]);
    await renderOrEdit(ctx, text, Markup.inlineKeyboard(kbRows));
  };

  const showApiDetail = async (ctx, name, extraNote = '') => {
    const p = adminService.getProviderDetails(name);
    if (!p) {
      await renderOrEdit(ctx, '⚠️ Provider not found.', buildAdminBackKeyboard('adm:apis'));
      return;
    }

    let text = `🔌 <b>${escapeHtml(p.display_name)}</b>\n\n`;
    text += `• <b>Type:</b> ${p.provider_type === 'music' ? 'Music Catalog' : 'Audio Recognition'}\n`;
    text += `• <b>Enabled:</b> ${p.enabled ? '✅ Yes' : '❌ No'}\n`;
    text += `• <b>Configured:</b> ${p.configured ? '✅ Ready' : '⚠️ Missing API Key'}\n`;
    text += `• <b>Priority:</b> ${p.priority} (lower = tried first)\n`;
    text += `• <b>Credentials:</b> <code>${escapeHtml(p.maskedKey)}</code>\n`;
    text += `• <b>Usage:</b> ${p.request_count} requests / ${p.error_count} errors\n`;
    text += `• <b>Last Status:</b> ${escapeHtml(p.last_status || 'untested')}\n`;
    if (extraNote) {
      text += `\n${extraNote}`;
    }

    const kbRows = [
      [Markup.button.callback(p.enabled ? '🔴 Disable Provider' : '🟢 Enable Provider', `adm:api_toggle:${p.name}`)],
      [
        Markup.button.callback('⬆️ Higher Priority', `adm:api_pri_up:${p.name}`),
        Markup.button.callback('⬇️ Lower Priority', `adm:api_pri_dn:${p.name}`)
      ],
      [Markup.button.callback('🩺 Test Connection', `adm:api_check:${p.name}`)]
    ];

    if (p.requires_key) {
      kbRows.push([Markup.button.callback('🔑 Configure API Key', `adm:api_key:${p.name}`)]);
    }
    kbRows.push([Markup.button.callback('⬅️ Back to APIs', 'adm:apis')]);

    await renderOrEdit(ctx, text, Markup.inlineKeyboard(kbRows));
  };

  bot.action('adm:apis', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showApisMenu(ctx);
  });

  bot.action(/^adm:api:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showApiDetail(ctx, ctx.match[1]);
  });

  bot.action(/^adm:api_toggle:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    const updated = adminService.toggleProvider(ctx.match[1]);
    await ctx.answerCbQuery(updated?.enabled ? 'Provider enabled.' : 'Provider disabled.');
    await showApiDetail(ctx, ctx.match[1]);
  });

  bot.action(/^adm:api_pri_up:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    adminService.adjustProviderPriority(ctx.match[1], -1);
    await ctx.answerCbQuery('Priority increased.');
    await showApiDetail(ctx, ctx.match[1]);
  });

  bot.action(/^adm:api_pri_dn:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    adminService.adjustProviderPriority(ctx.match[1], 1);
    await ctx.answerCbQuery('Priority decreased.');
    await showApiDetail(ctx, ctx.match[1]);
  });

  bot.action(/^adm:api_check:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery('Testing provider...');
    const res = await adminService.testProviderHealth(ctx.match[1]);
    const note = `<b>Health Check:</b> ${res.ok ? '✅' : '❌'} ${escapeHtml(res.message)}`;
    await showApiDetail(ctx, ctx.match[1], note);
  });

  bot.action(/^adm:api_key:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    const name = ctx.match[1];
    sessionStore.setStep(ctx.from.id, 'admin_set_api_key', { provider: name });

    const hint =
      name === 'acrcloud'
        ? 'Send <code>accessKey|accessSecret|host</code> (host optional).'
        : 'Send the API key/token now.';

    await renderOrEdit(
      ctx,
      `🔑 <b>Configure ${escapeHtml(name)} Credentials</b>\n\n${hint}\n\n<i>Your message will be deleted immediately after saving for security.</i>`,
      buildAdminBackKeyboard(`adm:api:${name}`)
    );
  });

  // 5. Bot Settings
  const showSettingsMenu = async (ctx) => {
    const s = adminService.getBotSettings();
    const text =
      '⚙️ <b>Bot Settings</b>\n\n' +
      `• <b>Max File Size:</b> ${escapeHtml(s[SETTING_KEYS.MAX_FILE_SIZE_MB])} MB\n` +
      `• <b>Rate Limit:</b> ${escapeHtml(s[SETTING_KEYS.RATE_LIMIT_MAX])} req / ${escapeHtml(s[SETTING_KEYS.RATE_LIMIT_WINDOW_SEC])}s\n` +
      `• <b>Default MP3 Quality:</b> ${escapeHtml(s[SETTING_KEYS.AUDIO_QUALITY])}\n` +
      `• <b>Results Per Page:</b> ${escapeHtml(s[SETTING_KEYS.SEARCH_RESULTS_PER_PAGE])}`;

    await renderOrEdit(
      ctx,
      text,
      Markup.inlineKeyboard([
        [
          Markup.button.callback('📦 Max Size (MB)', `adm:set:${SETTING_KEYS.MAX_FILE_SIZE_MB}`),
          Markup.button.callback('🎧 MP3 Quality', `adm:set:${SETTING_KEYS.AUDIO_QUALITY}`)
        ],
        [
          Markup.button.callback('🚦 Rate Limit Max', `adm:set:${SETTING_KEYS.RATE_LIMIT_MAX}`),
          Markup.button.callback('⏱ Rate Window (s)', `adm:set:${SETTING_KEYS.RATE_LIMIT_WINDOW_SEC}`)
        ],
        [Markup.button.callback('📄 Results Per Page', `adm:set:${SETTING_KEYS.SEARCH_RESULTS_PER_PAGE}`)],
        [Markup.button.callback('⬅️ Back to Admin Panel', 'adm:home')]
      ])
    );
  };

  bot.action('adm:settings', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showSettingsMenu(ctx);
  });

  bot.action(/^adm:set:([a-z0-9_]+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    const key = ctx.match[1];
    sessionStore.setStep(ctx.from.id, 'admin_set_setting', { key });

    const hint =
      key === SETTING_KEYS.AUDIO_QUALITY
        ? `Send one of: <code>${AUDIO_QUALITIES.join('</code>, <code>')}</code>`
        : 'Send the new numeric value:';

    await renderOrEdit(
      ctx,
      `⚙️ Update <code>${escapeHtml(key)}</code>\n\n${hint}`,
      buildAdminBackKeyboard('adm:settings')
    );
  });

  // 6. Broadcast Messages
  bot.action('adm:broadcast', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    const count = repos.users.listActiveTelegramIdsForBroadcast().length;
    sessionStore.setStep(ctx.from.id, 'admin_broadcast');
    await renderOrEdit(
      ctx,
      `📣 <b>Broadcast Message</b>\n\nActive recipients: <b>${count}</b> user(s).\nSend the message text you want to broadcast:`,
      buildAdminBackKeyboard()
    );
  });

  bot.action('adm:broadcast_confirm', adminOnly, async (ctx) => {
    const messageText = sessionStore.get(ctx.from.id, 'pendingBroadcast');
    if (!messageText) {
      await ctx.answerCbQuery('No pending broadcast message.', { show_alert: true });
      return;
    }

    await ctx.answerCbQuery('Sending broadcast...');
    sessionStore.set(ctx.from.id, 'pendingBroadcast', null);
    const ids = repos.users.listActiveTelegramIdsForBroadcast();

    await renderOrEdit(ctx, `📤 Sending broadcast to <b>${ids.length}</b> user(s)...`);

    let sent = 0;
    let failed = 0;
    for (const targetId of ids) {
      try {
        await ctx.telegram.sendMessage(targetId, messageText);
        sent += 1;
      } catch {
        failed += 1;
      }
      await new Promise((r) => setTimeout(r, 50));
    }

    await ctx.reply(
      `✅ <b>Broadcast Complete</b>\n\n• Sent: <b>${sent}</b>\n• Failed/Blocked: <b>${failed}</b>`,
      { parse_mode: 'HTML', ...buildAdminBackKeyboard() }
    );
  });

  // 7. Download Statistics
  bot.action('adm:downloads', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    const d = repos.downloads.getStats();
    let text = '⬇️ <b>Download Statistics</b>\n\n';
    text += `• <b>Total Attempts:</b> ${d.total}\n`;
    text += `• <b>Successful:</b> ${d.success} (${d.todaySuccess} today • ${d.monthSuccess} 30d)\n`;
    text += `• <b>Failed:</b> ${d.failed}\n\n`;

    if (d.byProvider.length > 0) {
      text += '<b>By Provider:</b>\n';
      for (const row of d.byProvider) {
        text += `• ${escapeHtml(row.provider)}: ${row.success_count} ok / ${row.failed_count} failed\n`;
      }
      text += '\n';
    }

    if (d.recent.length > 0) {
      text += '<b>Recent Downloads:</b>\n';
      d.recent.slice(0, 6).forEach((item) => {
        const icon = item.status === 'success' ? '✅' : '❌';
        const size = item.file_size ? ` (${formatBytes(item.file_size)})` : '';
        text += `${icon} ${escapeHtml(item.title)} — ${escapeHtml(item.artist)}${size}\n`;
      });
    }

    await renderOrEdit(ctx, text, buildAdminBackKeyboard());
  });

  // 8. Error Logs
  const showLogsPage = async (ctx, page = 0) => {
    const limit = 6;
    const { rows, total } = repos.errorLogs.listRecent({ limit, offset: page * limit });
    const totalPages = Math.max(1, Math.ceil(total / limit));

    let text = `🚨 <b>Error Logs</b> (${total} total • Page ${page + 1}/${totalPages})\n\n`;
    if (!rows.length) {
      text += '<i>No error logs recorded.</i>';
    } else {
      for (const log of rows) {
        text += `• <b>[${escapeHtml(log.level.toUpperCase())}]</b> <code>${escapeHtml(log.source)}</code> (${escapeHtml(log.created_at)})\n`;
        text += `  ${escapeHtml(log.message.slice(0, 140))}\n`;
      }
    }

    const kbRows = [];
    const nav = [];
    if (page > 0) nav.push(Markup.button.callback('⬅️ Prev', `adm:logs:${page - 1}`));
    if (page < totalPages - 1) nav.push(Markup.button.callback('➡️ Next', `adm:logs:${page + 1}`));
    if (nav.length) kbRows.push(nav);
    if (total > 0) kbRows.push([Markup.button.callback('🗑 Clear All Logs', 'adm:logs_clear')]);
    kbRows.push([Markup.button.callback('⬅️ Back to Admin Panel', 'adm:home')]);

    await renderOrEdit(ctx, text, Markup.inlineKeyboard(kbRows));
  };

  bot.action(/^adm:logs:(\d+)$/, adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showLogsPage(ctx, Number(ctx.match[1]));
  });

  bot.action('adm:logs_clear', adminOnly, async (ctx) => {
    const cleared = repos.errorLogs.clearAll();
    await ctx.answerCbQuery(`Cleared ${cleared} log(s).`);
    await showLogsPage(ctx, 0);
  });

  // 9. Maintenance Mode
  const showMaintenanceMenu = async (ctx) => {
    const enabled = adminService.isMaintenanceMode();
    const text =
      '🛠 <b>Maintenance Mode</b>\n\n' +
      `Current Status: <b>${enabled ? '🔴 ON (Users blocked)' : '🟢 OFF (Normal operation)'}</b>\n\n` +
      'When enabled, regular users receive a maintenance notice while admins keep full access.';

    await renderOrEdit(
      ctx,
      text,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            enabled ? '🟢 Turn OFF Maintenance Mode' : '🔴 Turn ON Maintenance Mode',
            'adm:maint_toggle'
          )
        ],
        [Markup.button.callback('⬅️ Back to Admin Panel', 'adm:home')]
      ])
    );
  };

  bot.action('adm:maintenance', adminOnly, async (ctx) => {
    await ctx.answerCbQuery();
    await showMaintenanceMenu(ctx);
  });

  bot.action('adm:maint_toggle', adminOnly, async (ctx) => {
    const nextState = adminService.toggleMaintenanceMode();
    await ctx.answerCbQuery(`Maintenance mode ${nextState ? 'enabled' : 'disabled'}.`);
    await showMaintenanceMenu(ctx);
  });

  // Helper called by text message router when admin is in an input step
  return {
    async handleAdminTextStep(ctx, step) {
      // Re-verify admin authorization strictly!
      if (!repos.admins.isAdmin(ctx.from.id, deps.config.adminIds)) {
        sessionStore.clearStep(ctx.from.id);
        return false;
      }

      const text = ctx.message.text.trim();

      if (step.name === 'admin_user_search') {
        sessionStore.clearStep(ctx.from.id);
        await showUserDetail(ctx, text);
        return true;
      }

      if (step.name === 'admin_add_channel') {
        sessionStore.clearStep(ctx.from.id);
        const res = await adminService.addChannel(text, ctx.telegram, ctx.from.id);
        if (!res.ok) {
          await ctx.reply(`❌ ${escapeHtml(res.error)}`, {
            parse_mode: 'HTML',
            ...buildAdminBackKeyboard('adm:channels')
          });
          return true;
        }
        let msg = `✅ Channel <b>${escapeHtml(res.channel.channel_title || res.channel.channel_id)}</b> added.`;
        if (res.warning) {
          msg += `\n\n⚠️ ${escapeHtml(res.warning)}`;
        }
        await ctx.reply(msg, {
          parse_mode: 'HTML',
          ...buildAdminBackKeyboard('adm:channels')
        });
        return true;
      }

      if (step.name === 'admin_set_api_key') {
        const providerName = step.payload?.provider;
        sessionStore.clearStep(ctx.from.id);

        // Delete the user's message containing the API secret immediately
        await ctx.deleteMessage().catch(() => {});

        const res = adminService.updateProviderKey(providerName, text);
        if (!res.ok) {
          await ctx.reply(`❌ ${escapeHtml(res.error)}`, {
            parse_mode: 'HTML',
            ...buildAdminBackKeyboard(`adm:api:${providerName}`)
          });
          return true;
        }

        logger.info(`Admin updated API credentials for provider ${providerName}`, {
          source: 'adminHandler',
          adminId: ctx.from.id
        });
        await showApiDetail(ctx, providerName, '✅ <b>Credentials saved securely.</b>');
        return true;
      }

      if (step.name === 'admin_set_setting') {
        const key = step.payload?.key;
        sessionStore.clearStep(ctx.from.id);
        const res = adminService.updateBotSetting(key, text);
        if (!res.ok) {
          await ctx.reply(`❌ ${escapeHtml(res.error)}`, {
            parse_mode: 'HTML',
            ...buildAdminBackKeyboard('adm:settings')
          });
          return true;
        }
        await ctx.reply('✅ Setting updated.', buildAdminBackKeyboard('adm:settings'));
        return true;
      }

      if (step.name === 'admin_broadcast') {
        sessionStore.clearStep(ctx.from.id);
        sessionStore.set(ctx.from.id, 'pendingBroadcast', text);
        const count = repos.users.listActiveTelegramIdsForBroadcast().length;
        await ctx.reply(
          `📣 <b>Confirm Broadcast</b>\n\n<b>Recipients:</b> ${count}\n\n<b>Preview:</b>\n${escapeHtml(text)}`,
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
              [Markup.button.callback('🚀 Send Broadcast', 'adm:broadcast_confirm')],
              [Markup.button.callback('❌ Cancel', 'adm:home')]
            ])
          }
        );
        return true;
      }

      return false;
    }
  };
}

module.exports = { registerAdminHandlers };
