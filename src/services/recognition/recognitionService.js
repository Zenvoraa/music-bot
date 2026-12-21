const { AudDProvider } = require('./providers/auddProvider');
const { ACRCloudProvider } = require('./providers/acrcloudProvider');
const { AcoustIDProvider } = require('./providers/acoustidProvider');
const { PROVIDER_TYPES } = require('../../config/constants');
const { createTempPath, cleanupPaths } = require('../../utils/tempFiles');
const { logger } = require('../../utils/logger');

class RecognitionService {
  constructor({ repos, config, ffmpegService }) {
    this.repos = repos;
    this.config = config;
    this.ffmpegService = ffmpegService;
    this.providers = new Map();

    this.register(new AudDProvider({ timeoutMs: config.apiTimeoutMs }));
    this.register(new ACRCloudProvider({ timeoutMs: config.apiTimeoutMs }));
    this.register(
      new AcoustIDProvider({
        timeoutMs: config.apiTimeoutMs,
        fpcalcPath: config.fpcalcPath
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
    const rows = this.repos.providers.listByType(PROVIDER_TYPES.RECOGNITION);
    const active = [];
    for (const row of rows) {
      if (!row.enabled) continue;
      const instance = this.providers.get(row.name);
      if (!instance) continue;
      if (!instance.isConfigured(row.config, this.config)) continue;
      active.push({ meta: row, instance });
    }
    return active;
  }

  getAllProvidersStatus() {
    const rows = this.repos.providers.listByType(PROVIDER_TYPES.RECOGNITION);
    return rows.map((row) => {
      const instance = this.providers.get(row.name);
      return {
        ...row,
        configured: instance ? instance.isConfigured(row.config, this.config) : false
      };
    });
  }

  async checkHealth(name) {
    const row = this.repos.providers.getByName(name);
    const instance = this.providers.get(name);
    if (!row || !instance) {
      return { ok: false, status: 'not_found', message: 'Unknown recognition provider.' };
    }
    const result = await instance.healthCheck({ config: row.config, envConfig: this.config });
    this.repos.providers.updateHealthStatus(name, result.ok ? 'ok' : result.status);
    return result;
  }

  async recognizeAudioFile({ inputPath, sourceType = 'voice', userId = null, telegramId = null }) {
    const active = this.getActiveProviders();
    if (active.length === 0) {
      return {
        configured: false,
        recognized: false,
        message: 'No audio recognition provider is currently configured.'
      };
    }

    const samplePath = createTempPath(this.config.tempDir, 'rec-sample', '.mp3');
    const tempFiles = [samplePath];

    try {
      // Convert/trim voice note or uploaded audio to a normalized 15s MP3 clip
      let targetPath = inputPath;
      try {
        await this.ffmpegService.prepareRecognitionSample({
          inputPath,
          outputPath: samplePath,
          maxDurationSec: 15
        });
        targetPath = samplePath;
      } catch (ffErr) {
        logger.warn('FFmpeg recognition sample conversion failed, trying original file', {
          source: 'recognitionService',
          error: ffErr.message
        });
      }

      let lastError = null;

      for (const { meta, instance } of active) {
        try {
          const result = await instance.recognize(targetPath, {
            config: meta.config,
            envConfig: this.config
          });
          this.repos.providers.recordUsage(meta.name, true, 'ok');

          if (result && result.recognized) {
            if (telegramId) {
              this.repos.recognitions.recordRecognition({
                userId,
                telegramId,
                provider: meta.name,
                sourceType,
                recognizedTitle: result.title,
                recognizedArtist: result.artist,
                recognizedAlbum: result.album,
                confidence: result.confidence || 0,
                status: 'success'
              });
            }
            return {
              configured: true,
              ...result
            };
          }
        } catch (err) {
          lastError = err;
          this.repos.providers.recordUsage(meta.name, false, 'error');
          logger.warn(`Recognition provider ${meta.name} failed`, {
            source: 'recognitionService',
            provider: meta.name,
            error: err.message
          });
        }
      }

      if (telegramId) {
        this.repos.recognitions.recordRecognition({
          userId,
          telegramId,
          provider: active[0].meta.name,
          sourceType,
          status: 'failed',
          errorMessage: lastError ? lastError.message : 'No match found'
        });
      }

      return {
        configured: true,
        recognized: false,
        error: lastError ? lastError.message : null
      };
    } finally {
      await cleanupPaths(tempFiles);
    }
  }
}

module.exports = { RecognitionService };
