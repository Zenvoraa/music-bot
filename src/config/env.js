const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ quiet: true });

function parseAdminIds(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^\d+$/.test(id))
    .map((id) => Number(id));
}

function parsePositiveInt(value, fallback) {
  const num = Number.parseInt(value, 10);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function loadConfig(overrides = {}) {
  const merged = { ...process.env, ...overrides };

  const botToken = (merged.BOT_TOKEN || '').trim();
  const adminIds = parseAdminIds(merged.ADMIN_IDS);
  const rawDbPath = (merged.DATABASE_PATH || '').trim();
  const databasePath = rawDbPath === ':memory:'
    ? ':memory:'
    : rawDbPath
      ? path.resolve(process.cwd(), rawDbPath)
      : path.resolve(process.cwd(), 'data', 'bot.db');
  const tempDir = merged.TEMP_DIR
    ? path.resolve(process.cwd(), merged.TEMP_DIR)
    : path.resolve(process.cwd(), 'temp');
  const logDir = merged.LOG_DIR
    ? path.resolve(process.cwd(), merged.LOG_DIR)
    : path.resolve(process.cwd(), 'logs');

  return {
    nodeEnv: merged.NODE_ENV || 'development',
    logLevel: (merged.LOG_LEVEL || 'info').toLowerCase(),
    botToken,
    adminIds,
    databasePath,
    encryptionKey: (merged.ENCRYPTION_KEY || '').trim(),
    tempDir,
    logDir,

    // Music APIs
    jamendoClientId: (merged.JAMENDO_CLIENT_ID || '').trim(),
    musicBrainz: {
      appName: (merged.MUSICBRAINZ_APP_NAME || 'TelegramMusicBot').trim(),
      appVersion: (merged.MUSICBRAINZ_APP_VERSION || '1.0.0').trim(),
      contact: (merged.MUSICBRAINZ_CONTACT || 'https://github.com/example/telegram-music-bot').trim()
    },

    // Recognition APIs
    auddApiToken: (merged.AUDD_API_TOKEN || '').trim(),
    acrcloud: {
      accessKey: (merged.ACRCLOUD_ACCESS_KEY || '').trim(),
      accessSecret: (merged.ACRCLOUD_ACCESS_SECRET || '').trim(),
      host: (merged.ACRCLOUD_HOST || 'identify-eu-west-1.acrcloud.com').trim()
    },
    acoustidApiKey: (merged.ACOUSTID_API_KEY || '').trim(),
    fpcalcPath: (merged.FPCALC_PATH || 'fpcalc').trim(),

    // Audio binaries
    ffmpegPath: (merged.FFMPEG_PATH || '').trim(),
    ffprobePath: (merged.FFPROBE_PATH || '').trim(),

    // Limits & Timeouts
    maxDownloadSizeMb: Math.min(parsePositiveInt(merged.MAX_DOWNLOAD_SIZE_MB, 48), 50),
    apiTimeoutMs: parsePositiveInt(merged.API_TIMEOUT_MS, 15000),
    downloadTimeoutMs: parsePositiveInt(merged.DOWNLOAD_TIMEOUT_MS, 120000),
    rateLimitMaxRequests: parsePositiveInt(merged.RATE_LIMIT_MAX_REQUESTS, 20),
    rateLimitWindowMs: parsePositiveInt(merged.RATE_LIMIT_WINDOW_MS, 60000),
    searchResultsPerPage: Math.min(parsePositiveInt(merged.SEARCH_RESULTS_PER_PAGE, 5), 10)
  };
}

function validateBotConfig(cfg) {
  const errors = [];
  if (!cfg.botToken) {
    errors.push('BOT_TOKEN is required in .env to start the Telegram bot.');
  } else if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(cfg.botToken)) {
    errors.push('BOT_TOKEN format appears invalid.');
  }
  return errors;
}

module.exports = {
  loadConfig,
  validateBotConfig,
  parseAdminIds
};
