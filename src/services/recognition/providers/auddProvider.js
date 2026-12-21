const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { BaseRecognitionProvider } = require('./baseRecognitionProvider');

class AudDProvider extends BaseRecognitionProvider {
  constructor(options = {}) {
    super('audd', 'AudD Audio Recognition', { requiresKey: true });
    this.endpoint = 'https://api.audd.io/';
    this.timeoutMs = options.timeoutMs || 20000;
    this.http = options.http || axios.create({ timeout: this.timeoutMs });
  }

  getToken(config = {}, envConfig = {}) {
    return (config.apiToken || config.api_token || envConfig.auddApiToken || '').trim();
  }

  isConfigured(config = {}, envConfig = {}) {
    return Boolean(this.getToken(config, envConfig));
  }

  async recognize(filePath, { config = {}, envConfig = {} } = {}) {
    const apiToken = this.getToken(config, envConfig);
    if (!apiToken) {
      throw new Error('AUDD_API_TOKEN is not configured.');
    }

    const stat = await fs.promises.stat(filePath);
    if (stat.size > 10 * 1024 * 1024) {
      throw new Error('Audio sample exceeds AudD 10 MB limit.');
    }

    const form = new FormData();
    form.append('api_token', apiToken);
    form.append('file', fs.createReadStream(filePath));
    form.append('return', 'musicbrainz');

    const response = await this.http.post(this.endpoint, form, {
      headers: form.getHeaders()
    });

    const data = response.data || {};
    if (data.status === 'error') {
      const errMsg = data.error?.error_message || 'AudD API returned an error.';
      throw new Error(errMsg);
    }

    if (!data.result) {
      return { recognized: false, provider: this.name };
    }

    return {
      recognized: true,
      provider: this.name,
      title: data.result.title || 'Unknown Title',
      artist: data.result.artist || 'Unknown Artist',
      album: data.result.album || null,
      releaseDate: data.result.release_date || null,
      label: data.result.label || null,
      confidence: 0.92,
      externalLinks: {
        songLink: data.result.song_link || null
      }
    };
  }

  async healthCheck({ config = {}, envConfig = {} } = {}) {
    const apiToken = this.getToken(config, envConfig);
    if (!apiToken) {
      return {
        ok: false,
        status: 'missing_key',
        message: 'AUDD_API_TOKEN not configured (14-day / 300-req free trial at audd.io).'
      };
    }

    try {
      const res = await this.http.get(this.endpoint, { timeout: 8000 });
      if (res.status < 500) {
        return { ok: true, status: 'ok', message: 'Token configured & AudD endpoint reachable.' };
      }
      return { ok: false, status: 'error', message: `HTTP ${res.status}` };
    } catch (err) {
      if (err.response && err.response.status < 500) {
        return { ok: true, status: 'ok', message: 'Token configured & AudD endpoint reachable.' };
      }
      return { ok: false, status: 'error', message: err.message };
    }
  }
}

module.exports = { AudDProvider };
