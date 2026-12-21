const en = require('./en');
const fa = require('./fa');

const LOCALES = { en, fa };

function normalizeLang(lang) {
  return lang === 'fa' ? 'fa' : 'en';
}

function getCtxLang(ctx) {
  const uiLang = ctx?.state?.dbUser?.ui_language;
  if (uiLang === 'fa' || uiLang === 'en') {
    return uiLang;
  }
  const tgLang = String(ctx?.from?.language_code || '').toLowerCase();
  if (tgLang.startsWith('fa')) {
    return 'fa';
  }
  return 'en';
}

function t(lang, key, vars = {}) {
  const dict = LOCALES[normalizeLang(lang)] || en;
  let text = dict[key] ?? en[key] ?? key;

  for (const [k, v] of Object.entries(vars)) {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''));
  }

  return text;
}

module.exports = {
  LOCALES,
  normalizeLang,
  getCtxLang,
  t
};
