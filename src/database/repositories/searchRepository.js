class SearchRepository {
  constructor(db) {
    this.db = db;
  }

  recordSearch({ userId = null, telegramId, query, normalizedQuery = '', resultsCount = 0, providerSummary = {} }) {
    return this.db
      .prepare(
        `INSERT INTO music_searches (user_id, telegram_id, query, normalized_query, results_count, provider_summary)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        Number(telegramId),
        query,
        normalizedQuery,
        resultsCount,
        JSON.stringify(providerSummary)
      );
  }

  getStats() {
    const total = this.db.prepare('SELECT COUNT(*) AS count FROM music_searches').get().count;
    const today = this.db
      .prepare("SELECT COUNT(*) AS count FROM music_searches WHERE created_at >= datetime('now', '-1 day')")
      .get().count;
    const month = this.db
      .prepare("SELECT COUNT(*) AS count FROM music_searches WHERE created_at >= datetime('now', '-30 days')")
      .get().count;

    return { total, today, month };
  }
}

module.exports = { SearchRepository };
