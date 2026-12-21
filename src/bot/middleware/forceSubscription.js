const { SETTING_KEYS } = require('../../config/constants');
const { buildMembershipKeyboard } = require('../keyboards/membershipKeyboard');
const { logger } = require('../../utils/logger');
const { t, getCtxLang } = require('../../i18n');

const MEMBER_STATUSES = new Set(['member', 'administrator', 'creator']);

async function checkUserMembership({ telegram, userId, channels }) {
  const missing = [];
  const errors = [];

  for (const channel of channels) {
    try {
      const member = await telegram.getChatMember(channel.channel_id, userId);
      const isMember =
        MEMBER_STATUSES.has(member.status) ||
        (member.status === 'restricted' && member.is_member === true);

      if (!isMember) {
        missing.push(channel);
      }
    } catch (err) {
      logger.warn('Failed to verify channel membership via getChatMember', {
        source: 'forceSubscription',
        channelId: channel.channel_id,
        error: err.message
      });
      errors.push({ channel, error: err.message });
    }
  }

  return {
    allowed: missing.length === 0,
    missing,
    errors
  };
}

function createForceSubscriptionMiddleware({ repos }) {
  return async (ctx, next) => {
    if (!ctx.from) return next();

    // Admins always bypass mandatory channel membership
    if (ctx.state.isAdmin) {
      return next();
    }

    // Disabled by default!
    const enabled = repos.settings.getBoolean(SETTING_KEYS.FORCE_SUB_ENABLED, false);
    if (!enabled) {
      return next();
    }

    const channels = repos.channels.listActiveChannels();
    if (!channels.length) {
      return next();
    }

    // Allow clicking "Verify Membership" or choosing language
    if (ctx.callbackQuery && (ctx.callbackQuery.data === 'verify_membership' || /^lang:(en|fa)$/.test(ctx.callbackQuery.data))) {
      return next();
    }

    const check = await checkUserMembership({
      telegram: ctx.telegram,
      userId: ctx.from.id,
      channels
    });

    if (check.allowed) {
      return next();
    }

    const lang = getCtxLang(ctx);
    const keyboard = buildMembershipKeyboard(check.missing, lang);
    const text = t(lang, 'forceSubTitle');

    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(t(lang, 'forceSubCb'), { show_alert: true }).catch(() => {});
      await ctx.reply(text, { parse_mode: 'HTML', ...keyboard });
    } else {
      await ctx.reply(text, { parse_mode: 'HTML', ...keyboard });
    }
  };
}

module.exports = {
  createForceSubscriptionMiddleware,
  checkUserMembership
};
