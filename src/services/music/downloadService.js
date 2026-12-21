const fs = require('fs');
const axios = require('axios');
const { createTempPath, cleanupPaths } = require('../../utils/tempFiles');
const { logger } = require('../../utils/logger');
const { TELEGRAM_MAX_FILE_SIZE_BYTES, SETTING_KEYS } = require('../../config/constants');

async function downloadFileWithLimits({ url, destPath, timeoutMs = 120000, maxBytes, http = axios }) {
  const response = await http.get(url, {
    responseType: 'stream',
    timeout: timeoutMs,
    maxRedirects: 5,
    headers: {
      'User-Agent': 'TelegramMusicBot/1.0'
    }
  });

  const contentLength = Number(response.headers['content-length'] || 0);
  if (contentLength > 0 && contentLength > maxBytes) {
    response.data.destroy();
    const err = new Error(`File exceeds maximum allowed size (${(maxBytes / (1024 * 1024)).toFixed(1)} MB).`);
    err.code = 'FILE_TOO_LARGE';
    throw err;
  }

  let downloadedBytes = 0;

  await new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(destPath);
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      response.data.destroy();
      writer.destroy();
      reject(err);
    };

    response.data.on('data', (chunk) => {
      downloadedBytes += chunk.length;
      if (downloadedBytes > maxBytes) {
        const err = new Error(`Download exceeded maximum size limit (${(maxBytes / (1024 * 1024)).toFixed(1)} MB).`);
        err.code = 'FILE_TOO_LARGE';
        fail(err);
      }
    });

    response.data.on('error', fail);
    writer.on('error', fail);
    writer.on('finish', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });

    response.data.pipe(writer);
  });

  return downloadedBytes;
}

class DownloadService {
  constructor({ providerManager, ffmpegService, repos, config, http = axios }) {
    this.providerManager = providerManager;
    this.ffmpegService = ffmpegService;
    this.repos = repos;
    this.config = config;
    this.http = http;
  }

  async _downloadWithRetry(opts, maxRetries = 2) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await downloadFileWithLimits({ ...opts, http: this.http });
      } catch (err) {
        lastError = err;
        if (err.code === 'FILE_TOO_LARGE' || attempt === maxRetries) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
    throw lastError;
  }

  async prepareTrackForDelivery(track, { userId = null, telegramId = null } = {}) {
    if (!track) {
      throw new Error('Track not found.');
    }

    const providerEntry = this.providerManager.getProvider(track.provider);
    const providerRow = this.repos.providers.getByName(track.provider);

    if (providerEntry && !providerEntry.supportsDownloads) {
      throw new Error(
        'This track is metadata/stream-only and does not permit full MP3 downloading.'
      );
    }

    let resolvedTrack = track;
    if (providerEntry && typeof providerEntry.getTrackById === 'function') {
      try {
        const fresh = await providerEntry.getTrackById(track.id, {
          config: providerRow?.config || {},
          envConfig: this.config
        });
        if (fresh) {
          resolvedTrack = fresh;
        }
      } catch (err) {
        logger.warn('Failed to refresh track metadata before download', {
          source: 'downloadService',
          provider: track.provider,
          error: err.message
        });
      }
    }

    if (!resolvedTrack.downloadable || !resolvedTrack.downloadUrl) {
      throw new Error(
        'This track is metadata/stream-only and does not permit full MP3 downloading.'
      );
    }

    const maxMb = Math.min(
      this.repos.settings.getNumber(SETTING_KEYS.MAX_FILE_SIZE_MB, this.config.maxDownloadSizeMb),
      50
    );
    const maxBytes = Math.min(maxMb * 1024 * 1024, TELEGRAM_MAX_FILE_SIZE_BYTES);
    const qualityBitrate = this.repos.settings.get(SETTING_KEYS.AUDIO_QUALITY, '192k') || '192k';

    const tempPaths = [];
    const rawAudioPath = createTempPath(this.config.tempDir, 'dl-raw', '.audio');
    const mp3Path = createTempPath(this.config.tempDir, 'dl-out', '.mp3');
    tempPaths.push(rawAudioPath, mp3Path);

    let coverRawPath = null;
    let thumbPath = null;

    try {
      await this._downloadWithRetry({
        url: resolvedTrack.downloadUrl,
        destPath: rawAudioPath,
        timeoutMs: this.config.downloadTimeoutMs,
        maxBytes
      });

      // Download cover art if available (best-effort)
      if (resolvedTrack.artworkUrl) {
        try {
          coverRawPath = createTempPath(this.config.tempDir, 'cover-raw', '.jpg');
          thumbPath = createTempPath(this.config.tempDir, 'cover-thumb', '.jpg');
          tempPaths.push(coverRawPath, thumbPath);

          await downloadFileWithLimits({
            url: resolvedTrack.artworkUrl,
            destPath: coverRawPath,
            timeoutMs: 10000,
            maxBytes: 5 * 1024 * 1024,
            http: this.http
          });

          await this.ffmpegService.prepareThumbnail({
            inputPath: coverRawPath,
            outputPath: thumbPath
          });
        } catch {
          thumbPath = null;
          coverRawPath = null;
        }
      }

      const probeInfo = await this.ffmpegService.probe(rawAudioPath).catch(() => ({}));
      const isAlreadyMp3 =
        probeInfo.codec === 'mp3' ||
        (probeInfo.formatName || '').includes('mp3') ||
        String(resolvedTrack.downloadUrl).toLowerCase().includes('.mp3');

      try {
        await this.ffmpegService.convertToMp3({
          inputPath: rawAudioPath,
          outputPath: mp3Path,
          bitrate: qualityBitrate,
          copyIfMp3: isAlreadyMp3,
          coverPath: thumbPath,
          metadata: {
            title: resolvedTrack.title,
            artist: resolvedTrack.artist,
            album: resolvedTrack.album || resolvedTrack.providerName,
            comment: resolvedTrack.license || resolvedTrack.providerName
          }
        });
      } catch (ffErr) {
        if (isAlreadyMp3) {
          logger.warn('FFmpeg MP3 processing failed; falling back to direct MP3 delivery', {
            source: 'downloadService',
            error: ffErr.message
          });
          await fs.promises.copyFile(rawAudioPath, mp3Path);
        } else {
          throw ffErr;
        }
      }

      const finalStat = await fs.promises.stat(mp3Path);
      if (finalStat.size > TELEGRAM_MAX_FILE_SIZE_BYTES) {
        throw new Error('Converted MP3 exceeds Telegram 50 MB upload limit.');
      }

      const finalProbe = await this.ffmpegService.probe(mp3Path).catch(() => probeInfo);
      const duration = finalProbe.duration || resolvedTrack.duration || 0;
      const detectedBitrateKbps = finalProbe.bitrate
        ? `${Math.round(finalProbe.bitrate / 1000)}kbps`
        : resolvedTrack.quality;

      if (telegramId) {
        this.repos.downloads.recordDownload({
          userId,
          telegramId,
          provider: resolvedTrack.provider,
          trackId: resolvedTrack.id,
          title: resolvedTrack.title,
          artist: resolvedTrack.artist,
          album: resolvedTrack.album,
          quality: detectedBitrateKbps,
          fileSize: finalStat.size,
          duration,
          status: 'success'
        });
      }

      return {
        track: resolvedTrack,
        mp3Path,
        thumbPath,
        fileSize: finalStat.size,
        duration,
        quality: detectedBitrateKbps,
        cleanup: () => cleanupPaths(tempPaths)
      };
    } catch (err) {
      await cleanupPaths(tempPaths);

      if (telegramId) {
        try {
          this.repos.downloads.recordDownload({
            userId,
            telegramId,
            provider: resolvedTrack.provider,
            trackId: resolvedTrack.id,
            title: resolvedTrack.title,
            artist: resolvedTrack.artist,
            album: resolvedTrack.album,
            quality: resolvedTrack.quality,
            status: 'failed',
            errorMessage: err.message
          });
        } catch {
          // Ignore DB logging error
        }
      }

      throw err;
    }
  }
}

module.exports = {
  DownloadService,
  downloadFileWithLimits
};
