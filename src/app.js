const { loadConfig, validateBotConfig } = require('./config/env');
const { initDatabase } = require('./database');
const { FfmpegService } = require('./services/audio/ffmpegService');
const { MusicProviderManager } = require('./services/music/providerManager');
const { SearchService } = require('./services/music/searchService');
const { DownloadService } = require('./services/music/downloadService');
const { RecognitionService } = require('./services/recognition/recognitionService');
const { AdminService } = require('./admin/adminService');
const { SessionStore } = require('./bot/state/sessionStore');
const { createBotInstance } = require('./bot/bot');
const { ensureDir, sweepOldTempFiles } = require('./utils/tempFiles');
const { logger } = require('./utils/logger');

function createApplication(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  ensureDir(config.tempDir);
  ensureDir(config.logDir);
  logger.setLevel(config.logLevel);

  const { db, repos } = initDatabase(config);

  logger.setDbErrorSink((entry) => {
    repos.errorLogs.log(entry);
  });

  const ffmpegService = new FfmpegService(config);
  const musicProviderManager = new MusicProviderManager({ repos, config });
  const searchService = new SearchService({
    providerManager: musicProviderManager,
    repos,
    config
  });
  const downloadService = new DownloadService({
    providerManager: musicProviderManager,
    ffmpegService,
    repos,
    config
  });
  const recognitionService = new RecognitionService({
    repos,
    config,
    ffmpegService
  });
  const adminService = new AdminService({
    repos,
    config,
    musicProviderManager,
    recognitionService
  });

  const sessionStore = new SessionStore();

  const deps = {
    config,
    db,
    repos,
    ffmpegService,
    musicProviderManager,
    searchService,
    downloadService,
    recognitionService,
    adminService,
    sessionStore
  };

  let bot = null;
  let tempSweepTimer = null;
  let sessionSweepTimer = null;

  async function start() {
    const errors = validateBotConfig(config);
    if (errors.length > 0) {
      throw new Error(errors.join(' '));
    }

    const ffmpegOk = await ffmpegService.isAvailable();
    if (!ffmpegOk) {
      logger.warn('FFmpeg/FFprobe binary not detected in PATH. Audio conversion and recognition trimming will fail until FFmpeg is installed.', {
        source: 'startup'
      });
    } else {
      logger.info('FFmpeg and FFprobe verified available', { source: 'startup' });
    }

    await sweepOldTempFiles(config.tempDir, 0);
    tempSweepTimer = setInterval(() => {
      sweepOldTempFiles(config.tempDir, 30 * 60 * 1000).catch(() => {});
    }, 15 * 60 * 1000);
    tempSweepTimer.unref();

    sessionSweepTimer = setInterval(() => {
      sessionStore.sweepExpired();
    }, 10 * 60 * 1000);
    sessionSweepTimer.unref();

    bot = createBotInstance(deps);

    await bot.telegram.setMyCommands([
      { command: 'start', description: 'Open main menu / شروع' },
      { command: 'search', description: 'Search for music / جستجوی موزیک' },
      { command: 'lang', description: 'Change language / تغییر زبان' },
      { command: 'help', description: 'How to use / راهنما' },
      { command: 'admin', description: 'Admin control panel' }
    ]);

    logger.info('Starting Telegram bot polling...', {
      source: 'startup',
      sqliteDriver: db.driver,
      adminCount: config.adminIds.length
    });

    await bot.launch();
    logger.info('Telegram Music Downloader Bot is running.', { source: 'startup' });
  }

  async function stop(signal = 'SIGTERM') {
    logger.info(`Graceful shutdown initiated (${signal})`, { source: 'shutdown' });
    if (tempSweepTimer) clearInterval(tempSweepTimer);
    if (sessionSweepTimer) clearInterval(sessionSweepTimer);
    logger.setDbErrorSink(null);

    if (bot) {
      try {
        bot.stop(signal);
      } catch {
        // Ignore if bot wasn't running
      }
    }

    try {
      db.close();
    } catch {
      // Ignore DB close errors
    }
  }

  return {
    ...deps,
    start,
    stop
  };
}

module.exports = { createApplication };
