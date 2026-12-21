const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { t, getCtxLang } = require('../src/i18n');
const { buildMainMenuKeyboard, buildLanguageKeyboard } = require('../src/bot/keyboards/mainKeyboard');
const { getWelcomeText } = require('../src/bot/commands/startCommand');

test('i18n persists ui_language in SQLite and renders Persian and English UI correctly', () => {
  const cfg = loadConfig({ DATABASE_PATH: ':memory:' });
  const { db, repos } = initDatabase(cfg);

  // New user initially has ui_language = null (triggers language selection on /start)
  const created = repos.users.upsertFromTelegram({
    id: 777123,
    username: 'ali',
    first_name: 'Ali',
    language_code: 'en'
  });
  assert.equal(created.ui_language, null);

  // Selecting Persian saves ui_language = 'fa' and keeps it across upserts
  const updatedFa = repos.users.setUiLanguage(777123, 'fa');
  assert.equal(updatedFa.ui_language, 'fa');

  const afterUpsert = repos.users.upsertFromTelegram({
    id: 777123,
    username: 'ali',
    first_name: 'Ali',
    language_code: 'en'
  });
  assert.equal(afterUpsert.ui_language, 'fa');
  assert.equal(getCtxLang({ state: { dbUser: afterUpsert }, from: { language_code: 'en' } }), 'fa');

  // Verify Persian main menu keyboard & welcome copy
  const faMenu = buildMainMenuKeyboard('fa').reply_markup.inline_keyboard.flat();
  assert.ok(faMenu.some((b) => b.text.includes('جستجوی موزیک')));
  assert.ok(faMenu.some((b) => b.text.includes('تشخیص آهنگ')));
  assert.ok(getWelcomeText(repos, 'fa').includes('خوش آمدید'));

  // Verify English main menu keyboard & language selector
  const enMenu = buildMainMenuKeyboard('en').reply_markup.inline_keyboard.flat();
  assert.ok(enMenu.some((b) => b.text.includes('Search Music')));
  const langKb = buildLanguageKeyboard('en').reply_markup.inline_keyboard.flat();
  assert.equal(langKb.length, 2);
  assert.equal(langKb[0].callback_data, 'lang:fa');
  assert.equal(langKb[1].callback_data, 'lang:en');
  assert.ok(t('fa', 'languageUpdated').includes('فارسی'));

  db.close();
});
