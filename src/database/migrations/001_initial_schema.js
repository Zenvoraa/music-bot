module.exports = {
  version: 1,
  name: '001_initial_schema',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        telegram_id INTEGER NOT NULL UNIQUE,
        username TEXT,
        first_name TEXT,
        last_name TEXT,
        language_code TEXT DEFAULT 'en',
        is_blocked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_active_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id);
      CREATE INDEX IF NOT EXISTS idx_users_last_active_at ON users(last_active_at);
      CREATE INDEX IF NOT EXISTS idx_users_is_blocked ON users(is_blocked);

      CREATE TABLE IF NOT EXISTS administrators (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        telegram_id INTEGER NOT NULL UNIQUE,
        role TEXT NOT NULL DEFAULT 'admin',
        added_by INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_admins_telegram_id ON administrators(telegram_id);

      CREATE TABLE IF NOT EXISTS blocked_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        telegram_id INTEGER NOT NULL UNIQUE,
        reason TEXT,
        blocked_by INTEGER,
        blocked_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_blocked_users_telegram_id ON blocked_users(telegram_id);

      CREATE TABLE IF NOT EXISTS music_searches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        telegram_id INTEGER NOT NULL,
        query TEXT NOT NULL,
        normalized_query TEXT,
        results_count INTEGER NOT NULL DEFAULT 0,
        provider_summary TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_searches_telegram_id ON music_searches(telegram_id);
      CREATE INDEX IF NOT EXISTS idx_searches_created_at ON music_searches(created_at);

      CREATE TABLE IF NOT EXISTS download_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        telegram_id INTEGER NOT NULL,
        provider TEXT NOT NULL,
        track_id TEXT NOT NULL,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        album TEXT,
        quality TEXT,
        file_size INTEGER DEFAULT 0,
        duration INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        error_message TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_downloads_telegram_id ON download_history(telegram_id);
      CREATE INDEX IF NOT EXISTS idx_downloads_status ON download_history(status);
      CREATE INDEX IF NOT EXISTS idx_downloads_provider ON download_history(provider);
      CREATE INDEX IF NOT EXISTS idx_downloads_created_at ON download_history(created_at);

      CREATE TABLE IF NOT EXISTS recognition_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        telegram_id INTEGER NOT NULL,
        provider TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'voice',
        recognized_title TEXT,
        recognized_artist TEXT,
        recognized_album TEXT,
        confidence REAL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'failed',
        error_message TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_recognition_telegram_id ON recognition_history(telegram_id);
      CREATE INDEX IF NOT EXISTS idx_recognition_status ON recognition_history(status);
      CREATE INDEX IF NOT EXISTS idx_recognition_created_at ON recognition_history(created_at);

      CREATE TABLE IF NOT EXISTS api_providers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        provider_type TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        priority INTEGER NOT NULL DEFAULT 10,
        requires_key INTEGER NOT NULL DEFAULT 0,
        config_json TEXT NOT NULL DEFAULT '{}',
        request_count INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        last_status TEXT DEFAULT 'untested',
        last_checked_at TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_api_providers_type_priority ON api_providers(provider_type, priority);

      CREATE TABLE IF NOT EXISTS channel_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id TEXT NOT NULL UNIQUE,
        channel_username TEXT,
        channel_title TEXT,
        invite_link TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        added_by INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_channels_active ON channel_subscriptions(is_active);

      CREATE TABLE IF NOT EXISTS bot_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS error_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        level TEXT NOT NULL DEFAULT 'error',
        source TEXT NOT NULL DEFAULT 'app',
        message TEXT NOT NULL,
        details TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_error_logs_created_at ON error_logs(created_at);
      CREATE INDEX IF NOT EXISTS idx_error_logs_level ON error_logs(level);
    `);
  }
};
