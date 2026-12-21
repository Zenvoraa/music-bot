class UserRepository {
  constructor(db) {
    this.db = db;
  }

  upsertFromTelegram(tgUser) {
    if (!tgUser || !tgUser.id) return null;

    const existing = this.findByTelegramId(tgUser.id);
    if (existing) {
      this.db
        .prepare(
          `UPDATE users
           SET username = ?, first_name = ?, last_name = ?, language_code = ?, last_active_at = datetime('now')
           WHERE telegram_id = ?`
        )
        .run(
          tgUser.username || null,
          tgUser.first_name || null,
          tgUser.last_name || null,
          tgUser.language_code || existing.language_code || 'en',
          tgUser.id
        );
      return this.findByTelegramId(tgUser.id);
    }

    this.db
      .prepare(
        `INSERT INTO users (telegram_id, username, first_name, last_name, language_code)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        tgUser.id,
        tgUser.username || null,
        tgUser.first_name || null,
        tgUser.last_name || null,
        tgUser.language_code || 'en'
      );

    return this.findByTelegramId(tgUser.id);
  }

  findByTelegramId(telegramId) {
    return this.db
      .prepare('SELECT * FROM users WHERE telegram_id = ?')
      .get(Number(telegramId)) || null;
  }

  setUiLanguage(telegramId, lang) {
    const normalized = lang === 'fa' ? 'fa' : 'en';
    this.db
      .prepare("UPDATE users SET ui_language = ?, last_active_at = datetime('now') WHERE telegram_id = ?")
      .run(normalized, Number(telegramId));
    return this.findByTelegramId(telegramId);
  }

  isBlocked(telegramId) {
    const row = this.db
      .prepare(
        `SELECT u.is_blocked AS user_blocked, b.id AS block_record_id
         FROM users u
         LEFT JOIN blocked_users b ON b.telegram_id = u.telegram_id
         WHERE u.telegram_id = ?`
      )
      .get(Number(telegramId));

    if (!row) {
      const directBlock = this.db
        .prepare('SELECT id FROM blocked_users WHERE telegram_id = ?')
        .get(Number(telegramId));
      return Boolean(directBlock);
    }

    return Boolean(row.user_blocked || row.block_record_id);
  }

  blockUser(telegramId, reason = 'Blocked by administrator', blockedBy = null) {
    const id = Number(telegramId);
    const tx = this.db.transaction(() => {
      this.db
        .prepare('UPDATE users SET is_blocked = 1 WHERE telegram_id = ?')
        .run(id);

      this.db
        .prepare(
          `INSERT INTO blocked_users (telegram_id, reason, blocked_by)
           VALUES (?, ?, ?)
           ON CONFLICT(telegram_id) DO UPDATE SET
             reason = excluded.reason,
             blocked_by = excluded.blocked_by,
             blocked_at = datetime('now')`
        )
        .run(id, reason, blockedBy);
    });
    tx();
    return this.findByTelegramId(id);
  }

  unblockUser(telegramId) {
    const id = Number(telegramId);
    const tx = this.db.transaction(() => {
      this.db
        .prepare('UPDATE users SET is_blocked = 0 WHERE telegram_id = ?')
        .run(id);
      this.db
        .prepare('DELETE FROM blocked_users WHERE telegram_id = ?')
        .run(id);
    });
    tx();
    return this.findByTelegramId(id);
  }

  listUsers({ limit = 10, offset = 0 } = {}) {
    const rows = this.db
      .prepare(
        `SELECT * FROM users
         ORDER BY last_active_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(limit, offset);

    const total = this.db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    return { rows, total };
  }

  listActiveTelegramIdsForBroadcast() {
    return this.db
      .prepare(
        `SELECT telegram_id FROM users
         WHERE is_blocked = 0
           AND telegram_id NOT IN (SELECT telegram_id FROM blocked_users)`
      )
      .all()
      .map((r) => r.telegram_id);
  }

  getUserStats(telegramId) {
    const id = Number(telegramId);
    const user = this.findByTelegramId(id);
    if (!user) return null;

    const searches = this.db
      .prepare('SELECT COUNT(*) AS count FROM music_searches WHERE telegram_id = ?')
      .get(id).count;
    const downloadsOk = this.db
      .prepare("SELECT COUNT(*) AS count FROM download_history WHERE telegram_id = ? AND status = 'success'")
      .get(id).count;
    const downloadsFailed = this.db
      .prepare("SELECT COUNT(*) AS count FROM download_history WHERE telegram_id = ? AND status = 'failed'")
      .get(id).count;
    const recognitions = this.db
      .prepare("SELECT COUNT(*) AS count FROM recognition_history WHERE telegram_id = ? AND status = 'success'")
      .get(id).count;

    return {
      user,
      isBlocked: this.isBlocked(id),
      searches,
      downloadsOk,
      downloadsFailed,
      recognitions
    };
  }

  getGlobalUserCounts() {
    const total = this.db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const active24h = this.db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE last_active_at >= datetime('now', '-1 day')")
      .get().count;
    const active30d = this.db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE last_active_at >= datetime('now', '-30 days')")
      .get().count;
    const blocked = this.db
      .prepare('SELECT COUNT(*) AS count FROM users WHERE is_blocked = 1')
      .get().count;

    return { total, active24h, active30d, blocked };
  }
}

module.exports = { UserRepository };
