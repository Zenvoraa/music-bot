const axios = require('axios');
const { BaseMusicProvider } = require('./baseProvider');
const { parseMusicQuery } = require('../../../utils/text');

function parseArchiveLength(lengthVal) {
  if (!lengthVal) return 0;
  if (/^\d+(\.\d+)?$/.test(String(lengthVal))) {
    return Math.round(Number(lengthVal));
  }
  const parts = String(lengthVal).split(':').map(Number);
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function encodeArchiveFilePath(fileName) {
  return String(fileName)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function isDownloadAllowedByMetadata(metadata = {}) {
  if (metadata.access_restricted_item === 'true' || metadata.access_restricted_item === true) {
    return false;
  }
  const collection = Array.isArray(metadata.collection)
    ? metadata.collection
    : [metadata.collection].filter(Boolean);
  if (collection.includes('inlibrary') || collection.includes('printdisabled')) {
    return false;
  }
  return true;
}

class InternetArchiveProvider extends BaseMusicProvider {
  constructor(options = {}) {
    super('internet_archive', 'Internet Archive Audio', {
      requiresKey: false,
      supportsDownloads: true
    });
    this.baseUrl = 'https://archive.org';
    this.timeoutMs = options.timeoutMs || 15000;
    this.http = options.http || axios.create({
      timeout: this.timeoutMs,
      headers: {
        'User-Agent': 'TelegramMusicBot/1.0 (https://archive.org)'
      }
    });
  }

  isConfigured() {
    return true;
  }

  _buildLuceneQuery(rawQuery) {
    const parsed = parseMusicQuery(rawQuery);
    const terms = (parsed.normalized || parsed.raw)
      .replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2)
      .slice(0, 6);

    if (!terms.length) {
      return 'mediatype:audio';
    }

    const joined = terms.map((t) => `"${t}"`).join(' AND ');
    return `(${joined}) AND mediatype:audio`;
  }

  _pickBestMp3Files(files = [], limit = 2) {
    const candidates = files.filter((f) => {
      if (!f || !f.name) return false;
      const nameLower = f.name.toLowerCase();
      if (!nameLower.endsWith('.mp3')) return false;
      if (/(sample|preview|_64kb\.mp3$)/i.test(nameLower)) return false;
      const size = Number(f.size || 0);
      if (size > 0 && size < 40 * 1024) return false;
      const format = String(f.format || '');
      return format === 'VBR MP3' || format === 'MP3' || format.includes('MP3') || nameLower.endsWith('.mp3');
    });

    // Prefer VBR MP3 or explicit MP3 over derivative low-bitrate versions
    candidates.sort((a, b) => {
      const aVbr = a.format === 'VBR MP3' ? 1 : 0;
      const bVbr = b.format === 'VBR MP3' ? 1 : 0;
      if (aVbr !== bVbr) return bVbr - aVbr;
      return Number(b.size || 0) - Number(a.size || 0);
    });

    return candidates.slice(0, limit);
  }

  async search(query, { limit = 10 } = {}) {
    const luceneQuery = this._buildLuceneQuery(query);

    const searchRes = await this.http.get(`${this.baseUrl}/advancedsearch.php`, {
      params: {
        q: luceneQuery,
        'fl[]': ['identifier', 'title', 'creator', 'licenseurl', 'downloads'],
        'sort[]': 'downloads desc',
        rows: Math.min(limit, 8),
        page: 1,
        output: 'json'
      }
    });

    const docs = searchRes.data?.response?.docs || [];
    if (!docs.length) return [];

    // Fetch item metadata in parallel (bounded to top 5 items to remain fast)
    const topDocs = docs.slice(0, 5);
    const metaResults = await Promise.allSettled(
      topDocs.map((doc) => this.http.get(`${this.baseUrl}/metadata/${encodeURIComponent(doc.identifier)}`))
    );

    const tracks = [];
    for (let i = 0; i < topDocs.length; i++) {
      const doc = topDocs[i];
      const metaOutcome = metaResults[i];
      if (metaOutcome.status !== 'fulfilled') continue;

      const metaData = metaOutcome.value.data || {};
      if (metaData.is_dark) continue;
      const itemMeta = metaData.metadata || {};
      if (!isDownloadAllowedByMetadata(itemMeta)) continue;

      const mp3Files = this._pickBestMp3Files(metaData.files || [], 2);
      for (const file of mp3Files) {
        const artist =
          file.artist ||
          (Array.isArray(itemMeta.creator) ? itemMeta.creator[0] : itemMeta.creator) ||
          (Array.isArray(doc.creator) ? doc.creator[0] : doc.creator) ||
          'Internet Archive Artist';

        const title =
          file.title ||
          (Array.isArray(itemMeta.title) ? itemMeta.title[0] : itemMeta.title) ||
          doc.title ||
          file.name.replace(/\.mp3$/i, '');

        const album = file.album || (Array.isArray(itemMeta.album) ? itemMeta.album[0] : itemMeta.album) || null;
        const duration = parseArchiveLength(file.length);
        const fileSize = Number(file.size || 0) || null;
        const encodedFile = encodeArchiveFilePath(file.name);
        const license = itemMeta.licenseurl || itemMeta.rights || 'Internet Archive Public / Open Audio';

        tracks.push(
          this.normalizeTrack({
            id: `${doc.identifier}::${file.name}`,
            title,
            artist,
            album,
            duration,
            artworkUrl: `${this.baseUrl}/services/img/${encodeURIComponent(doc.identifier)}`,
            quality: file.bitrate ? `MP3 ${file.bitrate}kbps` : (file.format || 'VBR MP3'),
            downloadable: true,
            downloadUrl: `${this.baseUrl}/download/${encodeURIComponent(doc.identifier)}/${encodedFile}`,
            streamUrl: `${this.baseUrl}/download/${encodeURIComponent(doc.identifier)}/${encodedFile}`,
            license,
            externalUrl: `${this.baseUrl}/details/${encodeURIComponent(doc.identifier)}`,
            fileSize
          })
        );
      }
    }

    return tracks.slice(0, limit);
  }

  async getTrackById(trackId) {
    const sepIdx = String(trackId).indexOf('::');
    if (sepIdx === -1) return null;

    const identifier = trackId.slice(0, sepIdx);
    const fileName = trackId.slice(sepIdx + 2);

    const res = await this.http.get(`${this.baseUrl}/metadata/${encodeURIComponent(identifier)}`);
    const metaData = res.data || {};
    if (metaData.is_dark) return null;

    const itemMeta = metaData.metadata || {};
    if (!isDownloadAllowedByMetadata(itemMeta)) return null;

    const file = (metaData.files || []).find((f) => f.name === fileName);
    if (!file) return null;

    const artist =
      file.artist ||
      (Array.isArray(itemMeta.creator) ? itemMeta.creator[0] : itemMeta.creator) ||
      'Internet Archive Artist';
    const title =
      file.title ||
      (Array.isArray(itemMeta.title) ? itemMeta.title[0] : itemMeta.title) ||
      file.name.replace(/\.mp3$/i, '');

    return this.normalizeTrack({
      id: trackId,
      title,
      artist,
      album: file.album || null,
      duration: parseArchiveLength(file.length),
      artworkUrl: `${this.baseUrl}/services/img/${encodeURIComponent(identifier)}`,
      quality: file.bitrate ? `MP3 ${file.bitrate}kbps` : (file.format || 'VBR MP3'),
      downloadable: true,
      downloadUrl: `${this.baseUrl}/download/${encodeURIComponent(identifier)}/${encodeArchiveFilePath(file.name)}`,
      license: itemMeta.licenseurl || itemMeta.rights || 'Internet Archive Public / Open Audio',
      externalUrl: `${this.baseUrl}/details/${encodeURIComponent(identifier)}`,
      fileSize: Number(file.size || 0) || null
    });
  }

  async healthCheck() {
    try {
      const res = await this.http.get(`${this.baseUrl}/advancedsearch.php`, {
        params: {
          q: 'mediatype:audio',
          'fl[]': ['identifier'],
          rows: 1,
          output: 'json'
        }
      });
      const count = res.data?.response?.numFound ?? 0;
      return {
        ok: true,
        status: 'ok',
        message: `Connected (${count.toLocaleString()} audio items indexed)`
      };
    } catch (err) {
      return { ok: false, status: 'error', message: err.message };
    }
  }
}

module.exports = {
  InternetArchiveProvider,
  parseArchiveLength,
  isDownloadAllowedByMetadata
};
