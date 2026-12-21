const { executeSearch } = require('../handlers/searchHandler');
const { t, getCtxLang } = require('../../i18n');

function registerSearchCommand(bot, deps) {
  bot.command('search', async (ctx) => {
    const text = ctx.message?.text || '';
    const query = text.replace(/^\/search(@\w+)?\s*/i, '').trim();
    const lang = getCtxLang(ctx);

    if (!query) {
      deps.sessionStore.setStep(ctx.from.id, 'awaiting_search');
      await ctx.reply(t(lang, 'searchQuickPrompt'), { parse_mode: 'HTML' });
      return;
    }

    await executeSearch(ctx, query, deps);
  });
}

module.exports = { registerSearchCommand };
