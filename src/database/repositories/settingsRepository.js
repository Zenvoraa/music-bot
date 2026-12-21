const { DEFAULT_SETTINGS } = require('../../config/constants');

class SettingsRepository {
  constructor(db) {
    this.db = db;
  }

  seedDefaults(defaults = DEFAULT_SETTINGS) {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO bot_settings (key, value)
      VALUES (?, ?)
    `);
    for (const [key, value] of Object.entries(defaults)) {
      stmt.run(key, String(value));
    }
  }

  get(key, fallback = null) {
    const row = this.db.prepare('SELECT value FROM bot_settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  }

  getBoolean(key, fallback = false) {
    const val = this.get(key, null);
    if (val === null) return fallback;
    return val === '1' || val === 'true';
  }

  getNumber(key, fallback = 0) {
    const val = this.get(key, null);
    if (val === null) return fallback;
    const num = Number(val);
    return Number.isFinite(num) ? num : fallback;
  }

  set(key, value) {
    this.db
      .prepare(
        `INSERT INTO bot_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = datetime('now')`
      )
      .run(key, String(value));
  }

  getAll() {
    const rows = this.db.prepare('SELECT key, value, updated_at FROM bot_settings ORDER BY key ASC').all();
    const map = {};
    for (const row of rows) {
      map[row.key] = row.value;
    }
    return map;
  }
}

module.exports = { SettingsRepository };
