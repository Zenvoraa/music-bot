const { loadConfig } = require('../src/config/env');
const { initDatabase } = require('../src/database');
const { FfmpegService } = require('../src/services/audio/ffmpegService');
const { MusicProviderManager } = require('../src/services/music/providerManager');
const { RecognitionService } = require('../src/services/recognition/recognitionService');

async function main() {
  const config = loadConfig();
  const { db, repos } = initDatabase(config);
  const ffmpegService = new FfmpegService(config);
  const musicMgr = new MusicProviderManager({ repos, config });
  const recSvc = new RecognitionService({ repos, config, ffmpegService });

  const ffmpegOk = await ffmpegService.isAvailable();
  console.log(`FFmpeg / FFprobe: ${ffmpegOk ? 'OK' : 'MISSING (install ffmpeg)'}`);
  console.log(`SQLite Driver: ${db.driver}`);

  console.log('\nMusic Providers:');
  for (const p of musicMgr.getAllProvidersStatus()) {
    const res = await musicMgr.checkHealth(p.name);
    console.log(`- ${p.display_name}: enabled=${p.enabled}, configured=${p.configured}, health=${res.ok ? 'OK' : res.status} (${res.message})`);
  }

  console.log('\nRecognition Providers:');
  for (const p of recSvc.getAllProvidersStatus()) {
    const res = await recSvc.checkHealth(p.name);
    console.log(`- ${p.display_name}: enabled=${p.enabled}, configured=${p.configured}, health=${res.ok ? 'OK' : res.status} (${res.message})`);
  }

  db.close();
}

main().catch((err) => {
  console.error('Health check failed:', err.message);
  process.exit(1);
});
