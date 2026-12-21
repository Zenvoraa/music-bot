const { buildMainMenuKeyboard, buildLanguageKeyboard } = require('../keyboards/mainKeyboard');
const { SETTING_KEYS, DEFAULT_SETTINGS } = require('../../config/constants');
const { escapeHtml } = require('../../utils/text');
const { t, getCtxLang } = require('../../i18n');

function getWelcomeText(repos, lang = 'en') {
  const raw = repos.settings.get(SETTING_KEYS.WELCOME_MESSAGE, DEFAULT_SETTINGS.welcome_message);
  const body =
    lang === 'fa' && raw === DEFAULT_SETTINGS.welcome_message
      ? t('fa', 'defaultWelcomeBody')
      : escapeHtml(raw);
  return `${t(lang, 'welcomeTitle')}\n\n${body}`;
}

function registerStartCommand(bot, { repos, sessionStore }) {
  bot.start(async (ctx) => {
    if (ctx.from) {
      sessionStore.clearStep(ctx.from.id);
    }

    const uiLang = ctx.state?.dbUser?.ui_language;
    if (!uiLang) {
      await ctx.reply(t('en', 'chooseLanguageTitle'), {
        parse_mode: 'HTML',
        ...buildLanguageKeyboard('en')
      });
      return;
    }

    const lang = getCtxLang(ctx);
    await ctx.reply(getWelcomeText(repos, lang), {
      parse_mode: 'HTML',
      ...buildMainMenuKeyboard(lang)
    });
  });

  bot.command(['lang', 'language'], async (ctx) => {
    const lang = getCtxLang(ctx);
    await ctx.reply(t(lang, 'chooseLanguageTitle'), {
      parse_mode: 'HTML',
      ...buildLanguageKeyboard(lang)
    });
  });
}

module.exports = {
  registerStartCommand,
  getWelcomeText
};
