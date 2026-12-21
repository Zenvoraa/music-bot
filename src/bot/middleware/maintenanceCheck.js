const { SETTING_KEYS } = require('../../config/constants');
const { t, getCtxLang } = require('../../i18n');

function createMaintenanceMiddleware({ repos }) {
  return async (ctx, next) => {
    if (ctx.state.isAdmin) {
      return next();
    }

    const maintenance = repos.settings.getBoolean(SETTING_KEYS.MAINTENANCE_MODE, false);
    if (!maintenance) {
      return next();
    }

    const lang = getCtxLang(ctx);
    const msg = t(lang, 'maintenanceMsg');
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(msg, { show_alert: true }).catch(() => {});
    } else if (ctx.message) {
      await ctx.reply(msg);
    }
  };
}

module.exports = { createMaintenanceMiddleware };
