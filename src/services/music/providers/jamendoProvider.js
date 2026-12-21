const axios = require('axios');
const { BaseMusicProvider } = require('./baseProvider');
const { parseMusicQuery } = require('../../../utils/text');

class JamendoProvider extends BaseMusicProvider {
  constructor(options = {}) {
    super('jamendo', 'Jamendo Music (CC / Free)', {
      requiresKey: true,
      supportsDownloads: true
    });
    this.baseUrl = 'https://api.jamendo.com/v3.0';
    this.timeoutMs = options.timeoutMs || 15000;
    this.http = options.http || axios.create({ timeout: this.timeoutMs });
  }

  getClientId(config = {}, envConfig = {}) {
    return (config.clientId || config.client_id || envConfig.jamendoClientId || '').trim();
  }

  isConfigured(config = {}, envConfig = {}) {
    return Boolean(this.getClientId(config, envConfig));
  }

  async _queryTracks(params) {
    const res = await this.http.get(`${this.baseUrl}/tracks/`, { params });
    const data = res.data || {};
    if (data.headers && data.headers.status === 'failed') {
      const err = new Error(data.headers.error_message || 'Jamendo API error');
      err.code = data.headers.code;
      throw err;
    }
    return Array.isArray(data.results) ? data.results : [];
  }

  _mapTrack(item) {
    // Strictly verify Jamendo's audiodownload_allowed flag before marking downloadable
    const allowed = item.audiodownload_allowed === true && Boolean(item.audiodownload);

    return this.normalizeTrack({
      id: item.id,
      title: item.name,
      artist: item.artist_name,
      album: item.album_name || null,
      duration: item.duration || 0,
      artworkUrl: item.album_image || item.image || null,
      quality: allowed ? 'MP3 192kbps (VBR)' : 'Stream/Metadata Only (Download Restricted)',
      downloadable: allowed,
      downloadUrl: allowed ? item.audiodownload : null,
      streamUrl: item.audio || null,
      license: item.license_ccurl || 'Creative Commons (Jamendo)',
      externalUrl: item.shareurl || null
    });
  }

  async search(query, { config = {}, envConfig = {}, limit = 15 } = {}) {
    const clientId = this.getClientId(config, envConfig);
    if (!clientId) {
      return [];
    }

    const parsed = parseMusicQuery(query);
    const commonParams = {
      client_id: clientId,
      format: 'json',
      limit: Math.min(limit, 25),
      audioformat: 'mp32',
      audiodlformat: 'mp32',
      imagesize: 300,
      include: 'licenses',
      order: 'popularity_total'
    };

    const requests = [
      this._queryTracks({ ...commonParams, namesearch: parsed.raw })
    ];

    if (parsed.partA && parsed.partB) {
      requests.push(
        this._queryTracks({
          ...commonParams,
          namesearch: parsed.partA,
          artist_name: parsed.partB
        }),
        this._queryTracks({
          ...commonParams,
          namesearch: parsed.partB,
          artist_name: parsed.partA
        })
      );
    } else if (parsed.tokens.length >= 2) {
      // Also try artist_name search in case the user typed an artist name
      requests.push(
        this._queryTracks({
          ...commonParams,
          artist_name: parsed.raw
        })
      );
    }

    const settled = await Promise.allSettled(requests);
    const byId = new Map();

    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        for (const item of outcome.value) {
          if (!byId.has(String(item.id))) {
            byId.set(String(item.id), this._mapTrack(item));
          }
        }
      }
    }

    if (byId.size === 0 && settled.every((r) => r.status === 'rejected')) {
      throw settled[0].reason;
    }

    return [...byId.values()];
  }

  async getTrackById(trackId, { config = {}, envConfig = {} } = {}) {
    const clientId = this.getClientId(config, envConfig);
    if (!clientId) {
      throw new Error('Jamendo Client ID is not configured.');
    }

    const results = await this._queryTracks({
      client_id: clientId,
      format: 'json',
      id: String(trackId),
      audioformat: 'mp32',
      audiodlformat: 'mp32',
      imagesize: 300,
      include: 'licenses'
    });

    if (!results.length) {
      return null;
    }
    return this._mapTrack(results[0]);
  }

  async healthCheck({ config = {}, envConfig = {} } = {}) {
    const clientId = this.getClientId(config, envConfig);
    if (!clientId) {
      return { ok: false, status: 'missing_key', message: 'JAMENDO_CLIENT_ID is not configured.' };
    }
    try {
      const tracks = await this._queryTracks({
        client_id: clientId,
        format: 'json',
        limit: 1
      });
      return {
        ok: true,
        status: 'ok',
        message: `Connected (${tracks.length} sample track returned)`
      };
    } catch (err) {
      return { ok: false, status: 'error', message: err.message };
    }
  }
}

module.exports = { JamendoProvider };
