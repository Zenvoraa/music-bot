const path = require('path');

module.exports = {
  APP_NAME: 'Music Downloader Bot',
  APP_VERSION: '1.0.0',

  // Telegram Bot API standard upload limit is 50 MB
  TELEGRAM_MAX_FILE_SIZE_BYTES: 50 * 1024 * 1024,
  TELEGRAM_MAX_THUMB_SIZE_BYTES: 200 * 1024,
  TELEGRAM_MAX_MESSAGE_LENGTH: 4096,

  DEFAULT_PATHS: {
    DATABASE: path.resolve(process.cwd(), 'data', 'bot.db'),
    TEMP: path.resolve(process.cwd(), 'temp'),
    LOGS: path.resolve(process.cwd(), 'logs')
  },

  PROVIDER_TYPES: {
    MUSIC: 'music',
    RECOGNITION: 'recognition'
  },

  DOWNLOAD_STATUS: {
    PENDING: 'pending',
    SUCCESS: 'success',
    FAILED: 'failed'
  },

  SETTING_KEYS: {
    FORCE_SUB_ENABLED: 'force_sub_enabled',
    MAINTENANCE_MODE: 'maintenance_mode',
    MAX_FILE_SIZE_MB: 'max_file_size_mb',
    RATE_LIMIT_MAX: 'rate_limit_max',
    RATE_LIMIT_WINDOW_SEC: 'rate_limit_window_sec',
    AUDIO_QUALITY: 'audio_quality',
    SEARCH_RESULTS_PER_PAGE: 'search_results_per_page',
    WELCOME_MESSAGE: 'welcome_message'
  },

  DEFAULT_SETTINGS: {
    force_sub_enabled: '0', // MUST be disabled by default
    maintenance_mode: '0',
    max_file_size_mb: '48',
    rate_limit_max: '20',
    rate_limit_window_sec: '60',
    audio_quality: '192k',
    search_results_per_page: '5',
    welcome_message:
      'Welcome to Music Downloader!\n\nSearch for your favorite music or send a voice recording to identify a song.'
  },

  AUDIO_QUALITIES: ['128k', '192k', '256k', '320k']
};
