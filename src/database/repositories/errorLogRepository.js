class ErrorLogRepository {
  constructor(db) {
    this.db = db;
  }

  log({ level = 'error', source = 'app', message, details = null }) {
    return this.db
      .prepare(
        `INSERT INTO error_logs (level, source, message, details)
         VALUES (?, ?, ?, ?)`
      )
      .run(level, source, String(message).slice(0, 1000), details ? String(details).slice(0, 4000) : null);
  }

  listRecent({ limit = 10, offset = 0 } = {}) {
    const rows = this.db
      .prepare('SELECT * FROM error_logs ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(limit, offset);
    const total = this.db.prepare('SELECT COUNT(*) AS count FROM error_logs').get().count;
    return { rows, total };
  }

  clearAll() {
    return this.db.prepare('DELETE FROM error_logs').run().changes;
  }
}

module.exports = { ErrorLogRepository };
