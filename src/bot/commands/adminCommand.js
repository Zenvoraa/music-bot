const { buildAdminDashboardKeyboard } = require('../keyboards/adminKeyboard');
const { createAdminAuthMiddleware } = require('../middleware/adminAuth');

function registerAdminCommand(bot, deps) {
  const adminOnly = createAdminAuthMiddleware(deps);

  bot.command('admin', adminOnly, async (ctx) => {
    deps.sessionStore.clearStep(ctx.from.id);
    await ctx.reply(
      '🛡 <b>Admin Control Panel</b>\n\nSelect a management section below:',
      {
        parse_mode: 'HTML',
        ...buildAdminDashboardKeyboard()
      }
    );
  });
}

module.exports = { registerAdminCommand };
