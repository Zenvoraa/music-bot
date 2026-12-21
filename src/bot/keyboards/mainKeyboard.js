const { Markup } = require('telegraf');
const { t } = require('../../i18n');

function buildLanguageKeyboard(lang = 'en') {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(t(lang, 'langBtnFa'), 'lang:fa'),
      Markup.button.callback(t(lang, 'langBtnEn'), 'lang:en')
    ]
  ]);
}

function buildMainMenuKeyboard(lang = 'en') {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(t(lang, 'menuSearch'), 'menu:search'),
      Markup.button.callback(t(lang, 'menuIdentify'), 'menu:identify')
    ],
    [
      Markup.button.callback(t(lang, 'menuHelp'), 'menu:help'),
      Markup.button.callback(t(lang, 'menuAbout'), 'menu:about')
    ],
    [
      Markup.button.callback(t(lang, 'menuLanguage'), 'menu:language')
    ]
  ]);
}

function buildBackHomeKeyboard(lang = 'en') {
  return Markup.inlineKeyboard([
    [Markup.button.callback(t(lang, 'backToMenu'), 'menu:home')]
  ]);
}

module.exports = {
  buildLanguageKeyboard,
  buildMainMenuKeyboard,
  buildBackHomeKeyboard
};
