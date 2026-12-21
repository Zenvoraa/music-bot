const { JamendoProvider } = require('./providers/jamendoProvider');
const { InternetArchiveProvider } = require('./providers/internetArchiveProvider');
const { MusicBrainzProvider } = require('./providers/musicBrainzProvider');
const { PROVIDER_TYPES } = require('../../config/constants');

class MusicProviderManager {
  constructor({ repos, config }) {
    this.repos = repos;
    this.config = config;
    this.providers = new Map();

    this.register(new JamendoProvider({ timeoutMs: config.apiTimeoutMs }));
    this.register(new InternetArchiveProvider({ timeoutMs: config.apiTimeoutMs }));
    this.register(
      new MusicBrainzProvider({
        timeoutMs: config.apiTimeoutMs,
        musicBrainz: config.musicBrainz
      })
    );
  }

  register(provider) {
    this.providers.set(provider.name, provider);
  }

  getProvider(name) {
    return this.providers.get(name) || null;
  }

  getActiveProviders() {
    const dbRows = this.repos.providers.listByType(PROVIDER_TYPES.MUSIC);
    const active = [];

    for (const row of dbRows) {
      if (!row.enabled) continue;
      const instance = this.providers.get(row.name);
      if (!instance) continue;
      if (!instance.isConfigured(row.config, this.config)) {
        continue;
      }
      active.push({
        meta: row,
        instance
      });
    }

    return active;
  }

  getAllProvidersStatus() {
    const dbRows = this.repos.providers.listByType(PROVIDER_TYPES.MUSIC);
    return dbRows.map((row) => {
      const instance = this.providers.get(row.name);
      const configured = instance ? instance.isConfigured(row.config, this.config) : false;
      return {
        ...row,
        configured,
        supportsDownloads: instance ? instance.supportsDownloads : false
      };
    });
  }

  async checkHealth(name) {
    const row = this.repos.providers.getByName(name);
    const instance = this.providers.get(name);
    if (!row || !instance) {
      return { ok: false, status: 'not_found', message: 'Unknown provider.' };
    }
    const result = await instance.healthCheck({ config: row.config, envConfig: this.config });
    this.repos.providers.updateHealthStatus(name, result.ok ? 'ok' : result.status);
    return result;
  }
}

module.exports = { MusicProviderManager };
