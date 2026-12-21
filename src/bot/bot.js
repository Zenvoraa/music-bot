const https = require('https');
const { Telegraf } = require('telegraf');
const { createUserSyncMiddleware } = require('./middleware/userSync');
const { createBlockCheckMiddleware } = require('./middleware/blockCheck');
const { createMaintenanceMiddleware } = require('./middleware/maintenanceCheck');
const { createRateLimiterMiddleware } = require('./middleware/rateLimiter');
const { createForceSubscriptionMiddleware } = require('./middleware/forceSubscription');
const { registerStartCommand } = require('./commands/startCommand');
const { registerHelpCommand } = require('./commands/helpCommand');
const { registerSearchCommand } = require('./commands/searchCommand');
const { registerAdminCommand } = require('./commands/adminCommand');
const { registerMenuHandlers } = require('./handlers/menuHandler');
const { registerSearchHandlers, executeSearch } = require('./handlers/searchHandler');
const { registerDownloadHandlers } = require('./handlers/downloadHandler');
const { registerVoiceHandlers } = require('./handlers/voiceHandler');
const { registerAdminHandlers } = require('../admin/adminHandler');
const { logger } = require('../utils/logger');
const { t, getCtxLang } = require('../i18n');

function createBotInstance(deps) {
  const { config, repos, sessionStore } = deps;
  const telegramAgent = new https.Agent({ keepAlive: false, family: 4 });
  const bot = new Telegraf(config.botToken, {
    handlerTimeout: 5 * 60 * 1000,
    telegram: {
      agent: telegramAgent,
      attachmentAgent: telegramAgent
    }
  });

  bot.catch(async (err, ctx) => {
    logger.error('Unhandled Telegraf update error', {
      source: 'telegraf',
      updateType: ctx?.updateType,
      userId: ctx?.from?.id,
      error: err.message,
      stack: err.stack
    });

    const lang = getCtxLang(ctx);
    try {
      if (ctx?.callbackQuery) {
        await ctx.answerCbQuery(t(lang, 'unexpectedErrorCb')).catch(() => {});
      } else if (ctx?.reply) {
        await ctx.reply(t(lang, 'unexpectedError')).catch(() => {});
      }
    } catch {
      // Ignore reply errors inside error handler
    }
  });

  // Core middleware pipeline
  bot.use(createUserSyncMiddleware({ repos, config }));
  bot.use(createBlockCheckMiddleware({ repos }));
  bot.use(createMaintenanceMiddleware({ repos }));
  bot.use(createRateLimiterMiddleware({ repos, config }));
  bot.use(createForceSubscriptionMiddleware({ repos }));

  // Commands
  registerStartCommand(bot, deps);
  registerHelpCommand(bot, deps);
  registerSearchCommand(bot, deps);
  registerAdminCommand(bot, deps);

  // Handlers
  registerMenuHandlers(bot, deps);
  registerSearchHandlers(bot, deps);
  registerDownloadHandlers(bot, deps);
  registerVoiceHandlers(bot, deps);
  const adminRouter = registerAdminHandlers(bot, deps);

  // Text router for admin inputs, unknown commands, and direct song search
  bot.on('text', async (ctx) => {
    const text = (ctx.message?.text || '').trim();
    if (!text) return;

    const step = sessionStore.getStep(ctx.from.id);
    if (step && step.name.startsWith('admin_')) {
      const handled = await adminRouter.handleAdminTextStep(ctx, step);
      if (handled) return;
    }

    if (text.startsWith('/')) {
      await ctx.reply(t(getCtxLang(ctx), 'unknownCommand'));
      return;
    }

    if (step && step.name === 'awaiting_voice') {
      sessionStore.clearStep(ctx.from.id);
    }

    await executeSearch(ctx, text, deps);
  });

  return bot;
}

module.exports = { createBotInstance };
