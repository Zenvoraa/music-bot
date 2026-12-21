const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { JamendoProvider } = require('../src/services/music/providers/jamendoProvider');
const { InternetArchiveProvider } = require('../src/services/music/providers/internetArchiveProvider');
const { MusicBrainzProvider } = require('../src/services/music/providers/musicBrainzProvider');
const { MusicProviderManager } = require('../src/services/music/providerManager');
const { SearchService } = require('../src/services/music/searchService');

test('JamendoProvider strictly enforces audiodownload_allowed and never treats stream URL as download', async () => {
  const mockHttp = {
    async get() {
      return {
        data: {
          headers: { status: 'success' },
          results: [
            {
              id: '101',
              name: 'Allowed Track',
              artist_name: 'Open Artist',
              album_name: 'CC Album',
              duration: 210,
              audio: 'https://cdn.jamendo.com/stream/101.mp3',
              audiodownload: 'https://cdn.jamendo.com/dl/101.mp3',
              audiodownload_allowed: true,
              license_ccurl: 'https://creativecommons.org/licenses/by/4.0/'
            },
            {
              id: '102',
              name: 'Restricted Track',
              artist_name: 'Restricted Artist',
              duration: 180,
              audio: 'https://cdn.jamendo.com/stream/102.mp3',
              audiodownload: '',
              audiodownload_allowed: false
            }
          ]
        }
      };
    }
  };

  const provider = new JamendoProvider({ http: mockHttp });
  assert.equal(provider.isConfigured({}, { jamendoClientId: '' }), false);
  assert.equal(provider.isConfigured({}, { jamendoClientId: 'demo-id' }), true);

  const tracks = await provider.search('Open', { envConfig: { jamendoClientId: 'demo-id' } });
  const allowed = tracks.find((t) => t.id === '101');
  const restricted = tracks.find((t) => t.id === '102');

  assert.equal(allowed.downloadable, true);
  assert.equal(allowed.downloadUrl, 'https://cdn.jamendo.com/dl/101.mp3');

  assert.equal(restricted.downloadable, false);
  assert.equal(restricted.downloadUrl, null);
});

test('InternetArchiveProvider parses metadata, excludes samples, and builds direct MP3 URLs', async () => {
  const mockHttp = {
    async get(url) {
      if (url.includes('advancedsearch.php')) {
        return {
          data: {
            response: {
              docs: [{ identifier: 'persian-classic-01', title: 'Persian Santur', creator: 'Master Artist' }]
            }
          }
        };
      }
      if (url.includes('/metadata/persian-classic-01')) {
        return {
          data: {
            is_dark: false,
            metadata: {
              title: 'Persian Santur',
              creator: 'Master Artist',
              licenseurl: 'https://creativecommons.org/publicdomain/zero/1.0/'
            },
            files: [
              { name: 'track_sample.mp3', format: 'VBR MP3', size: '120000' },
              { name: 'santur_full.mp3', format: 'VBR MP3', size: '4500000', length: '03:45' }
            ]
          }
        };
      }
      throw new Error(`Unexpected URL ${url}`);
    }
  };

  const provider = new InternetArchiveProvider({ http: mockHttp });
  const tracks = await provider.search('Persian Santur');
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].downloadable, true);
  assert.equal(tracks[0].duration, 225);
  assert.equal(tracks[0].downloadUrl, 'https://archive.org/download/persian-classic-01/santur_full.mp3');
});

test('MusicBrainzProvider always returns metadata-only (non-downloadable) tracks', async () => {
  const mockHttp = {
    async get() {
      return {
        data: {
          recordings: [
            {
              id: 'mb-rec-1',
              title: 'Blinding Lights',
              length: 200040,
              'artist-credit': [{ name: 'The Weeknd', joinphrase: '' }],
              releases: [{ id: 'mb-rel-1', title: 'After Hours' }]
            }
          ]
        }
      };
    }
  };

  const mb = new MusicBrainzProvider({ http: mockHttp });
  const tracks = await mb.search('Blinding Light');
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].title, 'Blinding Lights');
  assert.equal(tracks[0].artist, 'The Weeknd');
  assert.equal(tracks[0].downloadable, false);
  assert.equal(tracks[0].downloadUrl, null);
});

test('SearchService resolves misspelled query via MusicBrainz hint and queries downloadable providers', async () => {
  const cfg = loadConfig({ DATABASE_PATH: ':memory:', JAMENDO_CLIENT_ID: 'test-client' });
  const { db, repos } = initDatabase(cfg);
  const manager = new MusicProviderManager({ repos, config: cfg });

  const queriesSeenByJamendo = [];
  manager.register({
    name: 'jamendo',
    displayName: 'Jamendo',
    supportsDownloads: true,
    isConfigured: () => true,
    async search(q) {
      queriesSeenByJamendo.push(q);
      if (q.includes('Blinding Lights')) {
        return [{
          id: 'j1',
          provider: 'jamendo',
          providerName: 'Jamendo',
          title: 'Blinding Lights (Cover)',
          artist: 'Synth Cover Band',
          duration: 195,
          quality: 'MP3 192kbps',
          downloadable: true,
          downloadUrl: 'https://cdn.jamendo.com/dl/j1.mp3'
        }];
      }
      return [];
    }
  });

  manager.register({
    name: 'internet_archive',
    displayName: 'Internet Archive',
    supportsDownloads: true,
    isConfigured: () => true,
    async search() { return []; }
  });

  manager.register({
    name: 'musicbrainz',
    displayName: 'MusicBrainz',
    supportsDownloads: false,
    isConfigured: () => true,
    async search() {
      return [{
        id: 'mb1',
        provider: 'musicbrainz',
        providerName: 'MusicBrainz',
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        duration: 200,
        quality: 'Metadata Only',
        downloadable: false,
        downloadUrl: null
      }];
    }
  });

  const searchService = new SearchService({ providerManager: manager, repos, config: cfg });
  const res = await searchService.search('Blinding Light', { telegramId: 12345 });

  assert.equal(res.didYouMean, 'Blinding Lights - The Weeknd');
  assert.ok(queriesSeenByJamendo.includes('Blinding Lights - The Weeknd'));
  assert.ok(res.tracks.some((t) => t.downloadable && t.title.includes('Blinding Lights')));
  assert.equal(repos.searches.getStats().total, 1);

  db.close();
});
