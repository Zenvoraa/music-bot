const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { runMigrations } = require('../src/database/migrator');
const { SETTING_KEYS } = require('../src/config/constants');
const { maskSecret } = require('../src/utils/crypto');

test('database initializes all required tables, seeds defaults, and preserves data on re-migration', () => {
  const cfg = loadConfig({
    DATABASE_PATH: ':memory:',
    BOT_TOKEN: '123456:TEST_TOKEN_SECRET_VALUE_FOR_ENCRYPTION',
    ADMIN_IDS: '111222333'
  });

  const { db, repos } = initDatabase(cfg);

  // Verify mandatory channel membership is DISABLED by default
  assert.equal(repos.settings.getBoolean(SETTING_KEYS.FORCE_SUB_ENABLED, true), false);

  // Verify seeded admin
  assert.equal(repos.admins.isAdmin(111222333, cfg.adminIds), true);
  assert.equal(repos.admins.isAdmin(999888777, cfg.adminIds), false);

  // Insert user and verify re-running migrations preserves data
  const user = repos.users.upsertFromTelegram({
    id: 555000111,
    username: 'tester',
    first_name: 'Test',
    language_code: 'fa'
  });
  assert.equal(user.telegram_id, 555000111);

  const newlyApplied = runMigrations(db);
  assert.deepEqual(newlyApplied, []);
  assert.equal(repos.users.findByTelegramId(555000111).username, 'tester');

  // Verify user blocking & stats
  repos.users.blockUser(555000111, 'Spamming', 111222333);
  assert.equal(repos.users.isBlocked(555000111), true);
  repos.users.unblockUser(555000111);
  assert.equal(repos.users.isBlocked(555000111), false);

  // Verify provider API key encryption at rest
  repos.providers.updateConfig('jamendo', { clientId: 'my_secret_jamendo_id_12345' });
  const rawRow = db.prepare("SELECT config_json FROM api_providers WHERE name = 'jamendo'").get();
  assert.ok(rawRow.config_json.includes('enc:v1:'));
  assert.equal(rawRow.config_json.includes('my_secret_jamendo_id_12345'), false);

  const decryptedRow = repos.providers.getByName('jamendo');
  assert.equal(decryptedRow.config.clientId, 'my_secret_jamendo_id_12345');
  assert.equal(maskSecret(decryptedRow.config.clientId), 'my_****345');

  db.close();
});
