const axios = require('axios');
const { BaseMusicProvider } = require('./baseProvider');
const { parseMusicQuery } = require('../../../utils/text');

class MusicBrainzProvider extends BaseMusicProvider {
  constructor(options = {}) {
    super('musicbrainz', 'MusicBrainz (Metadata Only)', {
      requiresKey: false,
      supportsDownloads: false // MusicBrainz does NOT host audio files
    });
    this.baseUrl = 'https://musicbrainz.org/ws/2';
    this.timeoutMs = options.timeoutMs || 15000;
    const mb = options.musicBrainz || {};
    this.userAgent = `${mb.appName || 'TelegramMusicBot'}/${mb.appVersion || '1.0.0'} ( ${mb.contact || 'https://github.com/example/telegram-music-bot'} )`;

    this.http = options.http || axios.create({
      timeout: this.timeoutMs,
      headers: {
        'User-Agent': this.userAgent,
        Accept: 'application/json'
      }
    });

    // Enforce MusicBrainz's strict <= 1 request/second rate limit
    this._lastRequestAt = 0;
    this._queue = Promise.resolve();
  }

  isConfigured() {
    return true;
  }

  _enqueue(fn) {
    const run = async () => {
      const elapsed = Date.now() - this._lastRequestAt;
      if (elapsed < 1100) {
        await new Promise((r) => setTimeout(r, 1100 - elapsed));
      }
      this._lastRequestAt = Date.now();
      return fn();
    };
    const next = this._queue.then(run, run);
    this._queue = next.catch(() => {});
    return next;
  }

  _buildQuery(rawQuery) {
    const parsed = parseMusicQuery(rawQuery);
    if (parsed.partA && parsed.partB) {
      const a = parsed.partA.replace(/"/g, '');
      const b = parsed.partB.replace(/"/g, '');
      return `(recording:"${a}"~ AND artist:"${b}"~) OR (recording:"${b}"~ AND artist:"${a}"~)`;
    }
    const tokens = parsed.tokens
      .map((t) => t.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ''))
      .filter((t) => t.length >= 2);
    if (!tokens.length) return rawQuery;
    // Fuzzy ~0.7 on each token improves recall for typos like "Blinding Light"
    return tokens.map((t) => `${t}~`).join(' AND ');
  }

  _mapRecording(rec) {
    const artistCredits = Array.isArray(rec['artist-credit']) ? rec['artist-credit'] : [];
    const artist = artistCredits
      .map((c) => `${c.name || c.artist?.name || ''}${c.joinphrase || ''}`)
      .join('')
      .trim() || 'Unknown Artist';

    const firstRelease = Array.isArray(rec.releases) && rec.releases.length > 0 ? rec.releases[0] : null;
    const album = firstRelease ? firstRelease.title : null;
    const artworkUrl = firstRelease?.id
      ? `https://coverartarchive.org/release/${firstRelease.id}/front-250`
      : null;

    return this.normalizeTrack({
      id: rec.id,
      title: rec.title,
      artist,
      album,
      duration: rec.length ? Math.round(rec.length / 1000) : 0,
      artworkUrl,
      quality: 'Metadata Only (No Audio File)',
      downloadable: false,
      downloadUrl: null,
      streamUrl: null,
      license: 'MusicBrainz Open Metadata (No Audio Download)',
      externalUrl: `https://musicbrainz.org/recording/${rec.id}`
    });
  }

  async search(query, { limit = 5 } = {}) {
    const lucene = this._buildQuery(query);
    const res = await this._enqueue(() =>
      this.http.get(`${this.baseUrl}/recording/`, {
        params: {
          query: lucene,
          fmt: 'json',
          limit: Math.min(limit, 10)
        }
      })
    );

    const recordings = res.data?.recordings || [];
    return recordings.map((rec) => this._mapRecording(rec));
  }

  async getTrackById(trackId) {
    const res = await this._enqueue(() =>
      this.http.get(`${this.baseUrl}/recording/${encodeURIComponent(trackId)}`, {
        params: {
          inc: 'artists+releases',
          fmt: 'json'
        }
      })
    );
    return res.data ? this._mapRecording(res.data) : null;
  }

  /**
   * Resolves misspelled queries like "Blinding Light" to canonical title + artist hints.
   */
  async resolveQueryHint(rawQuery) {
    try {
      const tracks = await this.search(rawQuery, { limit: 3 });
      if (!tracks.length) return null;
      return {
        title: tracks[0].title,
        artist: tracks[0].artist,
        album: tracks[0].album,
        tracks
      };
    } catch {
      return null;
    }
  }

  async healthCheck() {
    try {
      await this._enqueue(() =>
        this.http.get(`${this.baseUrl}/recording/`, {
          params: { query: 'test', fmt: 'json', limit: 1 }
        })
      );
      return { ok: true, status: 'ok', message: 'Connected (Metadata API ready)' };
    } catch (err) {
      return { ok: false, status: 'error', message: err.message };
    }
  }
}

module.exports = { MusicBrainzProvider };
