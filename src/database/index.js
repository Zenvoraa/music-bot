const { createSqliteDatabase } = require('./connection');
const { runMigrations } = require('./migrator');
const { PROVIDER_TYPES, DEFAULT_SETTINGS } = require('../config/constants');
const { UserRepository } = require('./repositories/userRepository');
const { AdminRepository } = require('./repositories/adminRepository');
const { SearchRepository } = require('./repositories/searchRepository');
const { DownloadRepository } = require('./repositories/downloadRepository');
const { RecognitionRepository } = require('./repositories/recognitionRepository');
const { ProviderRepository } = require('./repositories/providerRepository');
const { ChannelRepository } = require('./repositories/channelRepository');
const { SettingsRepository } = require('./repositories/settingsRepository');
const { ErrorLogRepository } = require('./repositories/errorLogRepository');

function initDatabase(config) {
  const db = createSqliteDatabase(config.databasePath);
  runMigrations(db);

  const encryptionSecret = config.encryptionKey || config.botToken || '';

  const repos = {
    users: new UserRepository(db),
    admins: new AdminRepository(db),
    searches: new SearchRepository(db),
    downloads: new DownloadRepository(db),
    recognitions: new RecognitionRepository(db),
    providers: new ProviderRepository(db, encryptionSecret),
    channels: new ChannelRepository(db),
    settings: new SettingsRepository(db),
    errorLogs: new ErrorLogRepository(db)
  };

  repos.admins.seedFromEnv(config.adminIds || []);
  repos.settings.seedDefaults({
    ...DEFAULT_SETTINGS,
    max_file_size_mb: String(config.maxDownloadSizeMb || 48),
    rate_limit_max: String(config.rateLimitMaxRequests || 20),
    rate_limit_window_sec: String(Math.round((config.rateLimitWindowMs || 60000) / 1000)),
    search_results_per_page: String(config.searchResultsPerPage || 5)
  });

  repos.providers.seedDefaults([
    {
      name: 'jamendo',
      displayName: 'Jamendo Music (CC / Free)',
      providerType: PROVIDER_TYPES.MUSIC,
      enabled: true,
      priority: 1,
      requiresKey: true,
      config: {}
    },
    {
      name: 'internet_archive',
      displayName: 'Internet Archive Audio',
      providerType: PROVIDER_TYPES.MUSIC,
      enabled: true,
      priority: 2,
      requiresKey: false,
      config: {}
    },
    {
      name: 'musicbrainz',
      displayName: 'MusicBrainz (Metadata Only)',
      providerType: PROVIDER_TYPES.MUSIC,
      enabled: true,
      priority: 3,
      requiresKey: false,
      config: {}
    },
    {
      name: 'audd',
      displayName: 'AudD Audio Recognition',
      providerType: PROVIDER_TYPES.RECOGNITION,
      enabled: true,
      priority: 1,
      requiresKey: true,
      config: {}
    },
    {
      name: 'acrcloud',
      displayName: 'ACRCloud Recognition',
      providerType: PROVIDER_TYPES.RECOGNITION,
      enabled: true,
      priority: 2,
      requiresKey: true,
      config: {}
    },
    {
      name: 'acoustid',
      displayName: 'AcoustID / Chromaprint',
      providerType: PROVIDER_TYPES.RECOGNITION,
      enabled: true,
      priority: 3,
      requiresKey: true,
      config: {}
    }
  ]);

  return { db, repos };
}

module.exports = {
  initDatabase
};
