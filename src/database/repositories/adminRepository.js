class AdminRepository {
  constructor(db) {
    this.db = db;
  }

  seedFromEnv(adminIds = []) {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO administrators (telegram_id, role)
      VALUES (?, 'superadmin')
    `);
    for (const id of adminIds) {
      if (Number.isFinite(id) && id > 0) {
        stmt.run(id);
      }
    }
  }

  isAdmin(telegramId, envAdminIds = []) {
    const numId = Number(telegramId);
    if (!Number.isFinite(numId) || numId <= 0) return false;
    if (Array.isArray(envAdminIds) && envAdminIds.includes(numId)) {
      return true;
    }
    const row = this.db
      .prepare('SELECT id FROM administrators WHERE telegram_id = ?')
      .get(numId);
    return Boolean(row);
  }

  listAdmins() {
    return this.db.prepare('SELECT * FROM administrators ORDER BY created_at ASC').all();
  }
}

module.exports = { AdminRepository };
