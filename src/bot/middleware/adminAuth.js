const { logger } = require('../../utils/logger');

function createAdminAuthMiddleware({ repos, config }) {
  return async (ctx, next) => {
    const userId = ctx.from?.id;
    const isAdmin = repos.admins.isAdmin(userId, config.adminIds);

    if (!isAdmin) {
      logger.warn('Unauthorized admin access attempt', {
        source: 'adminAuth',
        telegramId: userId,
        username: ctx.from?.username
      });

      if (ctx.callbackQuery) {
        await ctx.answerCbQuery('⛔ Unauthorized: Admin access required.', { show_alert: true });
      } else if (ctx.message) {
        await ctx.reply('⛔ You are not authorized to access the admin panel.');
      }
      return;
    }

    ctx.state.isAdmin = true;
    return next();
  };
}

module.exports = { createAdminAuthMiddleware };
