const { SETTING_KEYS, AUDIO_QUALITIES } = require('../config/constants');
const { maskSecret } = require('../utils/crypto');
const { validateTelegramId, validateChannelIdentifier, validatePositiveNumber } = require('../utils/validator');

class AdminService {
  constructor({ repos, config, musicProviderManager, recognitionService }) {
    this.repos = repos;
    this.config = config;
    this.musicProviderManager = musicProviderManager;
    this.recognitionService = recognitionService;
  }

  getBotStatistics() {
    return {
      users: this.repos.users.getGlobalUserCounts(),
      searches: this.repos.searches.getStats(),
      downloads: this.repos.downloads.getStats(),
      recognitions: this.repos.recognitions.getStats()
    };
  }

  listUsers(page = 0, limit = 8) {
    return this.repos.users.listUsers({ limit, offset: page * limit });
  }

  getUserDetails(rawId) {
    const valid = validateTelegramId(rawId);
    if (!valid.valid) return { error: valid.error };
    const stats = this.repos.users.getUserStats(valid.value);
    if (!stats) return { error: `No user found with Telegram ID ${valid.value}.` };
    return {
      ...stats,
      isAdmin: this.repos.admins.isAdmin(valid.value, this.config.adminIds)
    };
  }

  blockUser(targetId, adminId) {
    if (this.repos.admins.isAdmin(targetId, this.config.adminIds)) {
      return { ok: false, error: 'Cannot block an administrator.' };
    }
    this.repos.users.blockUser(targetId, 'Blocked via Admin Panel', adminId);
    return { ok: true };
  }

  unblockUser(targetId) {
    this.repos.users.unblockUser(targetId);
    return { ok: true };
  }

  getChannelSettings() {
    return {
      enabled: this.repos.settings.getBoolean(SETTING_KEYS.FORCE_SUB_ENABLED, false),
      channels: this.repos.channels.listAllChannels()
    };
  }

  setForceSubEnabled(enabled) {
    this.repos.settings.set(SETTING_KEYS.FORCE_SUB_ENABLED, enabled ? '1' : '0');
    return this.getChannelSettings();
  }

  async addChannel(rawInput, telegram, adminId) {
    const parsed = validateChannelIdentifier(rawInput);
    if (!parsed.valid) {
      return { ok: false, error: parsed.error };
    }

    let chatTitle = parsed.channelId;
    let resolvedId = parsed.channelId;
    let resolvedUsername = parsed.username;
    let inviteLink = parsed.username ? `https://t.me/${parsed.username}` : null;
    let botIsAdmin = false;
    let warning = null;

    if (telegram) {
      try {
        const chat = await telegram.getChat(parsed.channelId);
        chatTitle = chat.title || chat.username || parsed.channelId;
        resolvedId = chat.username ? `@${chat.username}` : String(chat.id);
        resolvedUsername = chat.username || resolvedUsername;
        if (chat.invite_link) inviteLink = chat.invite_link;

        const me = await telegram.getMe();
        const botMember = await telegram.getChatMember(chat.id, me.id);
        botIsAdmin = botMember.status === 'administrator' || botMember.status === 'creator';
        if (!botIsAdmin) {
          warning = 'Channel added, but the bot is NOT an administrator in this channel yet. Please promote the bot to admin so getChatMember works reliably.';
        }
      } catch (err) {
        return {
          ok: false,
          error: `Telegram could not access "${parsed.channelId}" (${err.message}). Make sure the channel exists and the bot has been added as an administrator.`
        };
      }
    }

    const saved = this.repos.channels.addChannel({
      channelId: resolvedId,
      channelUsername: resolvedUsername,
      channelTitle: chatTitle,
      inviteLink,
      addedBy: adminId
    });

    return { ok: true, channel: saved, botIsAdmin, warning };
  }

  removeChannel(idOrChannelId) {
    return this.repos.channels.removeChannel(idOrChannelId);
  }

  async verifyChannelsConfig(telegram) {
    const channels = this.repos.channels.listActiveChannels();
    const me = await telegram.getMe();
    const results = [];

    for (const ch of channels) {
      try {
        const chat = await telegram.getChat(ch.channel_id);
        const member = await telegram.getChatMember(chat.id, me.id);
        const isAdmin = member.status === 'administrator' || member.status === 'creator';
        results.push({
          channel: ch,
          ok: isAdmin,
          status: member.status,
          message: isAdmin ? 'Bot is administrator' : `Bot status is "${member.status}" (admin required)`
        });
      } catch (err) {
        results.push({
          channel: ch,
          ok: false,
          status: 'error',
          message: err.message
        });
      }
    }

    return results;
  }

  listProviders() {
    return [
      ...this.musicProviderManager.getAllProvidersStatus(),
      ...this.recognitionService.getAllProvidersStatus()
    ];
  }

  getProviderDetails(name) {
    const row = this.repos.providers.getByName(name);
    if (!row) return null;

    const all = this.listProviders();
    const enriched = all.find((p) => p.name === name) || row;

    let maskedKey = 'No key required';
    if (name === 'jamendo') {
      maskedKey = maskSecret(row.config.clientId || this.config.jamendoClientId);
    } else if (name === 'audd') {
      maskedKey = maskSecret(row.config.apiToken || this.config.auddApiToken);
    } else if (name === 'acoustid') {
      maskedKey = maskSecret(row.config.apiKey || this.config.acoustidApiKey);
    } else if (name === 'acrcloud') {
      const ak = row.config.accessKey || this.config.acrcloud.accessKey;
      const host = row.config.host || this.config.acrcloud.host;
      maskedKey = ak ? `${maskSecret(ak)} @ ${host}` : 'Not configured';
    }

    return {
      ...enriched,
      maskedKey
    };
  }

  toggleProvider(name) {
    const row = this.repos.providers.getByName(name);
    if (!row) return null;
    return this.repos.providers.setEnabled(name, !row.enabled);
  }

  adjustProviderPriority(name, delta) {
    const row = this.repos.providers.getByName(name);
    if (!row) return null;
    const nextPriority = Math.max(1, Math.min(99, row.priority + delta));
    return this.repos.providers.setPriority(name, nextPriority);
  }

  updateProviderKey(name, rawInput) {
    const value = String(rawInput || '').trim();
    if (!value) return { ok: false, error: 'API key cannot be empty.' };

    if (name === 'jamendo') {
      this.repos.providers.updateConfig(name, { clientId: value });
      return { ok: true };
    }
    if (name === 'audd') {
      this.repos.providers.updateConfig(name, { apiToken: value });
      return { ok: true };
    }
    if (name === 'acoustid') {
      this.repos.providers.updateConfig(name, { apiKey: value });
      return { ok: true };
    }
    if (name === 'acrcloud') {
      const parts = value.split('|').map((p) => p.trim());
      if (parts.length < 2 || !parts[0] || !parts[1]) {
        return {
          ok: false,
          error: 'For ACRCloud, send: accessKey|accessSecret|host (host optional, defaults to identify-eu-west-1.acrcloud.com)'
        };
      }
      this.repos.providers.updateConfig(name, {
        accessKey: parts[0],
        accessSecret: parts[1],
        host: parts[2] || this.config.acrcloud.host || 'identify-eu-west-1.acrcloud.com'
      });
      return { ok: true };
    }

    return { ok: false, error: 'This provider does not use an API key.' };
  }

  async testProviderHealth(name) {
    const row = this.repos.providers.getByName(name);
    if (!row) return { ok: false, message: 'Unknown provider.' };
    if (row.provider_type === 'music') {
      return this.musicProviderManager.checkHealth(name);
    }
    return this.recognitionService.checkHealth(name);
  }

  getBotSettings() {
    return this.repos.settings.getAll();
  }

  updateBotSetting(key, rawValue) {
    if (key === SETTING_KEYS.MAX_FILE_SIZE_MB) {
      const v = validatePositiveNumber(rawValue, 1, 50);
      if (!v.valid) return { ok: false, error: v.error };
      this.repos.settings.set(key, v.value);
      return { ok: true };
    }
    if (key === SETTING_KEYS.RATE_LIMIT_MAX) {
      const v = validatePositiveNumber(rawValue, 1, 200);
      if (!v.valid) return { ok: false, error: v.error };
      this.repos.settings.set(key, v.value);
      return { ok: true };
    }
    if (key === SETTING_KEYS.RATE_LIMIT_WINDOW_SEC) {
      const v = validatePositiveNumber(rawValue, 5, 3600);
      if (!v.valid) return { ok: false, error: v.error };
      this.repos.settings.set(key, v.value);
      return { ok: true };
    }
    if (key === SETTING_KEYS.SEARCH_RESULTS_PER_PAGE) {
      const v = validatePositiveNumber(rawValue, 1, 10);
      if (!v.valid) return { ok: false, error: v.error };
      this.repos.settings.set(key, v.value);
      return { ok: true };
    }
    if (key === SETTING_KEYS.AUDIO_QUALITY) {
      const val = String(rawValue || '').trim().toLowerCase();
      if (!AUDIO_QUALITIES.includes(val)) {
        return { ok: false, error: `Choose one of: ${AUDIO_QUALITIES.join(', ')}` };
      }
      this.repos.settings.set(key, val);
      return { ok: true };
    }
    return { ok: false, error: 'Unsupported setting key.' };
  }

  toggleMaintenanceMode() {
    const current = this.repos.settings.getBoolean(SETTING_KEYS.MAINTENANCE_MODE, false);
    this.repos.settings.set(SETTING_KEYS.MAINTENANCE_MODE, current ? '0' : '1');
    return !current;
  }

  isMaintenanceMode() {
    return this.repos.settings.getBoolean(SETTING_KEYS.MAINTENANCE_MODE, false);
  }
}

module.exports = { AdminService };
