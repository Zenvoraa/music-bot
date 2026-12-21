const { SETTING_KEYS } = require('../../config/constants');
const { t, getCtxLang } = require('../../i18n');

function createRateLimiterMiddleware({ repos, config }) {
  const hits = new Map();

  return async (ctx, next) => {
    if (!ctx.from) return next();
    if (ctx.state.isAdmin) return next();

    const maxRequests = repos.settings.getNumber(
      SETTING_KEYS.RATE_LIMIT_MAX,
      config.rateLimitMaxRequests || 20
    );
    const windowMs =
      repos.settings.getNumber(
        SETTING_KEYS.RATE_LIMIT_WINDOW_SEC,
        Math.round((config.rateLimitWindowMs || 60000) / 1000)
      ) * 1000;

    const userId = String(ctx.from.id);
    const now = Date.now();
    const timestamps = (hits.get(userId) || []).filter((tStamp) => now - tStamp < windowMs);

    if (timestamps.length >= maxRequests) {
      const waitSec = Math.ceil((windowMs - (now - timestamps[0])) / 1000);
      const lang = getCtxLang(ctx);
      if (ctx.callbackQuery) {
        await ctx.answerCbQuery(t(lang, 'rateLimitCb', { sec: waitSec }), { show_alert: true }).catch(() => {});
      } else if (ctx.message) {
        await ctx.reply(t(lang, 'rateLimitMsg', { sec: waitSec }));
      }
      return;
    }

    timestamps.push(now);
    hits.set(userId, timestamps);
    return next();
  };
}

module.exports = { createRateLimiterMiddleware };
