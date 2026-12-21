const { buildBackHomeKeyboard } = require('../keyboards/mainKeyboard');
const { t, getCtxLang } = require('../../i18n');

function getHelpText(lang = 'en') {
  return t(lang, 'helpText');
}

function getAboutText(lang = 'en') {
  return t(lang, 'aboutText');
}

function registerHelpCommand(bot) {
  bot.help(async (ctx) => {
    const lang = getCtxLang(ctx);
    await ctx.reply(getHelpText(lang), {
      parse_mode: 'HTML',
      ...buildBackHomeKeyboard(lang)
    });
  });
}

module.exports = {
  registerHelpCommand,
  getHelpText,
  getAboutText
};
