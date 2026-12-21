class BaseMusicProvider {
  constructor(name, displayName, options = {}) {
    this.name = name;
    this.displayName = displayName;
    this.requiresKey = Boolean(options.requiresKey);
    this.supportsDownloads = Boolean(options.supportsDownloads);
  }

  isConfigured(_config = {}) {
    return true;
  }

  async search(_query, _options = {}) {
    throw new Error(`search() not implemented for provider ${this.name}`);
  }

  async getTrackById(_trackId, _options = {}) {
    throw new Error(`getTrackById() not implemented for provider ${this.name}`);
  }

  async healthCheck(_options = {}) {
    throw new Error(`healthCheck() not implemented for provider ${this.name}`);
  }

  normalizeTrack(raw) {
    const downloadable = Boolean(raw.downloadable && raw.downloadUrl);
    return {
      id: String(raw.id),
      provider: this.name,
      providerName: this.displayName,
      title: raw.title || 'Unknown Title',
      artist: raw.artist || 'Unknown Artist',
      album: raw.album || null,
      duration: Math.max(0, Math.round(Number(raw.duration) || 0)),
      artworkUrl: raw.artworkUrl || null,
      quality: raw.quality || (downloadable ? 'MP3' : 'Metadata Only'),
      downloadable,
      downloadUrl: downloadable ? raw.downloadUrl : null,
      streamUrl: raw.streamUrl || null,
      license: raw.license || null,
      externalUrl: raw.externalUrl || null,
      fileSize: raw.fileSize ? Number(raw.fileSize) : null
    };
  }
}

module.exports = { BaseMusicProvider };
