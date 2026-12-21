const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Readable } = require('stream');
const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { MusicProviderManager } = require('../src/services/music/providerManager');
const { DownloadService } = require('../src/services/music/downloadService');

test('DownloadService rejects non-downloadable tracks and cleans up temp files after delivery', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-test-'));
  const cfg = loadConfig({ DATABASE_PATH: ':memory:', TEMP_DIR: tmpDir, MAX_DOWNLOAD_SIZE_MB: 5 });
  const { db, repos } = initDatabase(cfg);
  const manager = new MusicProviderManager({ repos, config: cfg });

  let ffmpegMetadataReceived = null;
  const mockFfmpeg = {
    async probe() {
      return { duration: 120, bitrate: 192000, codec: 'mp3', formatName: 'mp3' };
    },
    async prepareThumbnail({ inputPath, outputPath }) {
      fs.copyFileSync(inputPath, outputPath);
      return outputPath;
    },
    async convertToMp3({ inputPath, outputPath, metadata }) {
      ffmpegMetadataReceived = metadata;
      fs.copyFileSync(inputPath, outputPath);
      return outputPath;
    }
  };

  const mockHttp = {
    async get(url) {
      if (url.endsWith('.jpg')) {
        return {
          headers: { 'content-length': '12' },
          data: Readable.from([Buffer.from('fake-jpg-art')])
        };
      }
      return {
        headers: { 'content-length': '16' },
        data: Readable.from([Buffer.from('fake-mp3-content')])
      };
    }
  };

  const downloadService = new DownloadService({
    providerManager: manager,
    ffmpegService: mockFfmpeg,
    repos,
    config: cfg,
    http: mockHttp
  });

  // 1. Metadata-only track must be rejected
  await assert.rejects(
    () =>
      downloadService.prepareTrackForDelivery(
        {
          id: 'mb-1',
          provider: 'musicbrainz',
          providerName: 'MusicBrainz',
          title: 'Locked Track',
          artist: 'Artist',
          downloadable: false,
          downloadUrl: null
        },
        { telegramId: 1001 }
      ),
    /does not permit full MP3 downloading/i
  );

  // 2. Authorized downloadable track succeeds, sets ID3 metadata, logs to DB, and cleans temp files
  const prepared = await downloadService.prepareTrackForDelivery(
    {
      id: 'ia-1',
      provider: 'internet_archive',
      providerName: 'Internet Archive',
      title: 'Free Song',
      artist: 'Open Singer',
      album: 'Open Album',
      artworkUrl: 'https://example.com/cover.jpg',
      license: 'CC-BY-4.0',
      downloadable: true,
      downloadUrl: 'https://example.com/song.mp3'
    },
    { telegramId: 1001 }
  );

  assert.ok(fs.existsSync(prepared.mp3Path));
  assert.ok(fs.existsSync(prepared.thumbPath));
  assert.equal(ffmpegMetadataReceived.title, 'Free Song');
  assert.equal(ffmpegMetadataReceived.artist, 'Open Singer');
  assert.equal(repos.downloads.getStats().success, 1);

  await prepared.cleanup();
  assert.equal(fs.existsSync(prepared.mp3Path), false);
  assert.equal(fs.existsSync(prepared.thumbPath), false);

  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
