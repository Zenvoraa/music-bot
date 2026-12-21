const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { ACRCloudProvider, buildAcrSignature } = require('../src/services/recognition/providers/acrcloudProvider');
const { AudDProvider } = require('../src/services/recognition/providers/auddProvider');
const { RecognitionService } = require('../src/services/recognition/recognitionService');

test('ACRCloud signature generation produces deterministic HMAC-SHA1 base64 signature', () => {
  const sig = buildAcrSignature({
    httpMethod: 'POST',
    httpUri: '/v1/identify',
    accessKey: 'test_key',
    dataType: 'audio',
    signatureVersion: '1',
    timestamp: 1700000000,
    accessSecret: 'test_secret'
  });

  assert.equal(typeof sig, 'string');
  assert.ok(sig.endsWith('='));
  assert.equal(sig.length, 28);
});

test('AudDProvider and ACRCloudProvider parse recognition responses accurately', async () => {
  const tmpFile = path.join(os.tmpdir(), `rec-test-${Date.now()}.mp3`);
  fs.writeFileSync(tmpFile, Buffer.from('fake-mp3-bytes'));

  try {
    const audd = new AudDProvider({
      http: {
        async post() {
          return {
            data: {
              status: 'success',
              result: {
                title: 'Blinding Lights',
                artist: 'The Weeknd',
                album: 'After Hours'
              }
            }
          };
        }
      }
    });

    const auddRes = await audd.recognize(tmpFile, { envConfig: { auddApiToken: 'token123' } });
    assert.equal(auddRes.recognized, true);
    assert.equal(auddRes.title, 'Blinding Lights');
    assert.equal(auddRes.artist, 'The Weeknd');

    const acr = new ACRCloudProvider({
      http: {
        async post() {
          return {
            data: {
              status: { code: 1001, msg: 'No result' }
            }
          };
        }
      }
    });

    const acrRes = await acr.recognize(tmpFile, {
      envConfig: {
        acrcloud: { accessKey: 'ak', accessSecret: 'as', host: 'identify-eu-west-1.acrcloud.com' }
      }
    });
    assert.equal(acrRes.recognized, false);
  } finally {
    fs.unlinkSync(tmpFile);
  }
});

test('RecognitionService handles unconfigured state gracefully and logs successful recognition', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-svc-'));
  const tmpVoice = path.join(tmpDir, 'voice.ogg');
  fs.writeFileSync(tmpVoice, Buffer.from('voice-bytes'));

  const cfg = loadConfig({ DATABASE_PATH: ':memory:', TEMP_DIR: tmpDir });
  const { db, repos } = initDatabase(cfg);

  const mockFfmpeg = {
    async prepareRecognitionSample({ inputPath, outputPath }) {
      fs.copyFileSync(inputPath, outputPath);
      return outputPath;
    }
  };

  const svc = new RecognitionService({ repos, config: cfg, ffmpegService: mockFfmpeg });

  // No keys configured initially
  const unconf = await svc.recognizeAudioFile({ inputPath: tmpVoice, telegramId: 42 });
  assert.equal(unconf.configured, false);
  assert.equal(unconf.recognized, false);

  // Register mocked AudD provider
  svc.register({
    name: 'audd',
    displayName: 'AudD',
    isConfigured: () => true,
    async recognize() {
      return {
        recognized: true,
        provider: 'audd',
        title: 'Test Track',
        artist: 'Test Singer',
        album: 'Test Album',
        confidence: 0.95
      };
    }
  });

  const rec = await svc.recognizeAudioFile({ inputPath: tmpVoice, telegramId: 42, sourceType: 'voice' });
  assert.equal(rec.configured, true);
  assert.equal(rec.recognized, true);
  assert.equal(rec.title, 'Test Track');
  assert.equal(repos.recognitions.getStats().success, 1);

  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
