const { t, getCtxLang } = require('../../i18n');

function createBlockCheckMiddleware({ repos }) {
  return async (ctx, next) => {
    if (!ctx.from) return next();
    if (ctx.state.isAdmin) return next();

    if (repos.users.isBlocked(ctx.from.id)) {
      const lang = getCtxLang(ctx);
      if (ctx.callbackQuery) {
        await ctx.answerCbQuery(t(lang, 'blockedCb'), { show_alert: true }).catch(() => {});
      } else if (ctx.message) {
        await ctx.reply(t(lang, 'blockedMsg'));
      }
      return;
    }

    return next();
  };
}

module.exports = { createBlockCheckMiddleware };
