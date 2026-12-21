const {
  buildMainMenuKeyboard,
  buildBackHomeKeyboard,
  buildLanguageKeyboard
} = require('../keyboards/mainKeyboard');
const { getWelcomeText } = require('../commands/startCommand');
const { getHelpText, getAboutText } = require('../commands/helpCommand');
const { checkUserMembership } = require('../middleware/forceSubscription');
const { buildMembershipKeyboard } = require('../keyboards/membershipKeyboard');
const { t, getCtxLang } = require('../../i18n');

function registerMenuHandlers(bot, { repos, sessionStore }) {
  bot.action(/^lang:(en|fa)$/, async (ctx) => {
    const chosenLang = ctx.match[1];
    if (ctx.from) {
      ctx.state.dbUser = repos.users.setUiLanguage(ctx.from.id, chosenLang);
      sessionStore.clearStep(ctx.from.id);
    }
    await ctx.answerCbQuery().catch(() => {});

    const text = `${t(chosenLang, 'languageUpdated')}\n\n${getWelcomeText(repos, chosenLang)}`;
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildMainMenuKeyboard(chosenLang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildMainMenuKeyboard(chosenLang)
      });
    }
  });

  bot.action('menu:language', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const lang = getCtxLang(ctx);
    const text = t(lang, 'chooseLanguageTitle');
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildLanguageKeyboard(lang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildLanguageKeyboard(lang)
      });
    }
  });

  bot.action('menu:home', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    sessionStore.clearStep(ctx.from.id);
    const lang = getCtxLang(ctx);
    const text = getWelcomeText(repos, lang);
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildMainMenuKeyboard(lang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildMainMenuKeyboard(lang)
      });
    }
  });

  bot.action('menu:search', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    sessionStore.setStep(ctx.from.id, 'awaiting_search');
    const lang = getCtxLang(ctx);
    const text = `${t(lang, 'searchPromptTitle')}\n\n${t(lang, 'searchPromptBody')}`;
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    }
  });

  bot.action('menu:identify', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    sessionStore.setStep(ctx.from.id, 'awaiting_voice');
    const lang = getCtxLang(ctx);
    const text = `${t(lang, 'identifyPromptTitle')}\n\n${t(lang, 'identifyPromptBody')}`;
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    }
  });

  bot.action('menu:help', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const lang = getCtxLang(ctx);
    const text = getHelpText(lang);
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    }
  });

  bot.action('menu:about', async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const lang = getCtxLang(ctx);
    const text = getAboutText(lang);
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        ...buildBackHomeKeyboard(lang)
      });
    }
  });

  bot.action('verify_membership', async (ctx) => {
    const lang = getCtxLang(ctx);
    const channels = repos.channels.listActiveChannels();
    if (!channels.length) {
      await ctx.answerCbQuery(t(lang, 'forceSubVerifiedCb')).catch(() => {});
      if (!ctx.state?.dbUser?.ui_language) {
        await ctx.reply(t('en', 'chooseLanguageTitle'), {
          parse_mode: 'HTML',
          ...buildLanguageKeyboard('en')
        });
      } else {
        await ctx.reply(getWelcomeText(repos, lang), {
          parse_mode: 'HTML',
          ...buildMainMenuKeyboard(lang)
        });
      }
      return;
    }

    const check = await checkUserMembership({
      telegram: ctx.telegram,
      userId: ctx.from.id,
      channels
    });

    if (check.allowed) {
      await ctx.answerCbQuery(t(lang, 'forceSubVerifiedCb')).catch(() => {});
      if (!ctx.state?.dbUser?.ui_language) {
        await ctx.editMessageText(t('en', 'chooseLanguageTitle'), {
          parse_mode: 'HTML',
          ...buildLanguageKeyboard('en')
        }).catch(() => {});
      } else {
        await ctx.editMessageText(getWelcomeText(repos, lang), {
          parse_mode: 'HTML',
          ...buildMainMenuKeyboard(lang)
        }).catch(() => {});
      }
    } else {
      await ctx.answerCbQuery(t(lang, 'forceSubNotJoinedCb'), { show_alert: true }).catch(() => {});
      await ctx.editMessageReplyMarkup(buildMembershipKeyboard(check.missing, lang).reply_markup).catch(() => {});
    }
  });
}

module.exports = { registerMenuHandlers };
