class DownloadRepository {
  constructor(db) {
    this.db = db;
  }

  recordDownload({
    userId = null,
    telegramId,
    provider,
    trackId,
    title,
    artist,
    album = null,
    quality = null,
    fileSize = 0,
    duration = 0,
    status = 'success',
    errorMessage = null
  }) {
    return this.db
      .prepare(
        `INSERT INTO download_history
         (user_id, telegram_id, provider, track_id, title, artist, album, quality, file_size, duration, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        Number(telegramId),
        provider,
        String(trackId),
        title,
        artist,
        album,
        quality,
        fileSize,
        duration,
        status,
        errorMessage
      );
  }

  getStats() {
    const total = this.db.prepare('SELECT COUNT(*) AS count FROM download_history').get().count;
    const success = this.db
      .prepare("SELECT COUNT(*) AS count FROM download_history WHERE status = 'success'")
      .get().count;
    const failed = this.db
      .prepare("SELECT COUNT(*) AS count FROM download_history WHERE status = 'failed'")
      .get().count;
    const todaySuccess = this.db
      .prepare("SELECT COUNT(*) AS count FROM download_history WHERE status = 'success' AND created_at >= datetime('now', '-1 day')")
      .get().count;
    const monthSuccess = this.db
      .prepare("SELECT COUNT(*) AS count FROM download_history WHERE status = 'success' AND created_at >= datetime('now', '-30 days')")
      .get().count;

    const byProvider = this.db
      .prepare(
        `SELECT provider,
                SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS success_count,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count
         FROM download_history
         GROUP BY provider
         ORDER BY success_count DESC`
      )
      .all();

    const topTracks = this.db
      .prepare(
        `SELECT title, artist, provider, COUNT(*) AS downloads
         FROM download_history
         WHERE status = 'success'
         GROUP BY title, artist, provider
         ORDER BY downloads DESC
         LIMIT 10`
      )
      .all();

    const recent = this.db
      .prepare(
        `SELECT title, artist, provider, status, quality, file_size, created_at
         FROM download_history
         ORDER BY created_at DESC
         LIMIT 10`
      )
      .all();

    return {
      total,
      success,
      failed,
      todaySuccess,
      monthSuccess,
      byProvider,
      topTracks,
      recent
    };
  }
}

module.exports = { DownloadRepository };
