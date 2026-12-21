const axios = require('axios');
const { BaseRecognitionProvider } = require('./baseRecognitionProvider');
const { runExecFile } = require('../../audio/ffmpegService');

class AcoustIDProvider extends BaseRecognitionProvider {
  constructor(options = {}) {
    super('acoustid', 'AcoustID / Chromaprint', { requiresKey: true });
    this.endpoint = 'https://api.acoustid.org/v2/lookup';
    this.timeoutMs = options.timeoutMs || 15000;
    this.fpcalcPath = options.fpcalcPath || 'fpcalc';
    this.http = options.http || axios.create({ timeout: this.timeoutMs });
  }

  getApiKey(config = {}, envConfig = {}) {
    return (config.apiKey || config.api_key || envConfig.acoustidApiKey || '').trim();
  }

  isConfigured(config = {}, envConfig = {}) {
    return Boolean(this.getApiKey(config, envConfig));
  }

  async generateFingerprint(filePath) {
    const { stdout } = await runExecFile(this.fpcalcPath, ['-json', filePath], 20000);
    const parsed = JSON.parse(stdout || '{}');
    if (!parsed.fingerprint || !parsed.duration) {
      throw new Error('fpcalc did not produce a valid Chromaprint fingerprint.');
    }
    return {
      duration: Math.round(Number(parsed.duration)),
      fingerprint: parsed.fingerprint
    };
  }

  async recognize(filePath, { config = {}, envConfig = {} } = {}) {
    const apiKey = this.getApiKey(config, envConfig);
    if (!apiKey) {
      throw new Error('ACOUSTID_API_KEY is not configured.');
    }

    const { duration, fingerprint } = await this.generateFingerprint(filePath);
    const params = new URLSearchParams({
      client: apiKey,
      format: 'json',
      duration: String(duration),
      fingerprint,
      meta: 'recordings+releasegroups'
    });

    const response = await this.http.post(this.endpoint, params.toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });

    const data = response.data || {};
    if (data.status !== 'ok') {
      throw new Error(data.error?.message || 'AcoustID lookup failed.');
    }

    const best = (data.results || []).find((r) => Array.isArray(r.recordings) && r.recordings.length > 0);
    if (!best) {
      return { recognized: false, provider: this.name };
    }

    const rec = best.recordings[0];
    const artist = Array.isArray(rec.artists) && rec.artists.length > 0
      ? rec.artists.map((a) => a.name).join(', ')
      : 'Unknown Artist';
    const album = rec.releasegroups?.[0]?.title || null;

    return {
      recognized: true,
      provider: this.name,
      title: rec.title || 'Unknown Title',
      artist,
      album,
      releaseDate: null,
      label: null,
      confidence: Number((best.score ?? 0.5).toFixed(2)),
      externalLinks: rec.id ? { musicbrainz: `https://musicbrainz.org/recording/${rec.id}` } : null
    };
  }

  async healthCheck({ config = {}, envConfig = {} } = {}) {
    const apiKey = this.getApiKey(config, envConfig);
    if (!apiKey) {
      return {
        ok: false,
        status: 'missing_key',
        message: 'ACOUSTID_API_KEY not configured (free key at acoustid.org + fpcalc binary).'
      };
    }

    try {
      await runExecFile(this.fpcalcPath, ['-version'], 5000);
      return { ok: true, status: 'ok', message: 'API key configured & fpcalc binary available.' };
    } catch {
      return {
        ok: false,
        status: 'missing_binary',
        message: 'API key set, but fpcalc (libchromaprint-tools) binary is not installed.'
      };
    }
  }
}

module.exports = { AcoustIDProvider };
