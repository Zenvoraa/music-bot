class RecognitionRepository {
  constructor(db) {
    this.db = db;
  }

  recordRecognition({
    userId = null,
    telegramId,
    provider,
    sourceType = 'voice',
    recognizedTitle = null,
    recognizedArtist = null,
    recognizedAlbum = null,
    confidence = 0,
    status = 'success',
    errorMessage = null
  }) {
    return this.db
      .prepare(
        `INSERT INTO recognition_history
         (user_id, telegram_id, provider, source_type, recognized_title, recognized_artist, recognized_album, confidence, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        Number(telegramId),
        provider,
        sourceType,
        recognizedTitle,
        recognizedArtist,
        recognizedAlbum,
        confidence,
        status,
        errorMessage
      );
  }

  getStats() {
    const total = this.db.prepare('SELECT COUNT(*) AS count FROM recognition_history').get().count;
    const success = this.db
      .prepare("SELECT COUNT(*) AS count FROM recognition_history WHERE status = 'success'")
      .get().count;
    const todaySuccess = this.db
      .prepare("SELECT COUNT(*) AS count FROM recognition_history WHERE status = 'success' AND created_at >= datetime('now', '-1 day')")
      .get().count;
    const monthSuccess = this.db
      .prepare("SELECT COUNT(*) AS count FROM recognition_history WHERE status = 'success' AND created_at >= datetime('now', '-30 days')")
      .get().count;

    return { total, success, todaySuccess, monthSuccess };
  }
}

module.exports = { RecognitionRepository };
