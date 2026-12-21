const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

function runExecFile(bin, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          error.stderr = stderr;
          error.stdout = stdout;
          return reject(error);
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

function resolveBinary(explicitPath, systemName, staticPkgName) {
  if (explicitPath && fs.existsSync(explicitPath)) {
    return explicitPath;
  }

  // Check system PATH synchronously via PATH scan
  const pathEnv = process.env.PATH || '';
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];

  for (const dir of pathDirs) {
    for (const ext of extensions) {
      const candidate = path.join(dir, `${systemName}${ext}`);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // Ignore stat errors
      }
    }
  }

  if (staticPkgName) {
    try {
      const mod = require(staticPkgName);
      const candidate = typeof mod === 'string' ? mod : mod?.path;
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).size > 1000000) {
        return candidate;
      }
    } catch {
      // Optional static dependency not installed
    }
  }

  return systemName;
}

class FfmpegService {
  constructor(config = {}) {
    this.ffmpegBin = resolveBinary(config.ffmpegPath, 'ffmpeg', 'ffmpeg-static');
    this.ffprobeBin = resolveBinary(config.ffprobePath, 'ffprobe', 'ffprobe-static');
  }

  async isAvailable() {
    try {
      await runExecFile(this.ffmpegBin, ['-version'], 5000);
      await runExecFile(this.ffprobeBin, ['-version'], 5000);
      return true;
    } catch {
      return false;
    }
  }

  async probe(filePath) {
    const { stdout } = await runExecFile(
      this.ffprobeBin,
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath
      ],
      20000
    );

    const data = JSON.parse(stdout || '{}');
    const format = data.format || {};
    const audioStream = (data.streams || []).find((s) => s.codec_type === 'audio') || {};

    return {
      duration: Math.round(Number(format.duration || audioStream.duration || 0)),
      bitrate: Number(format.bit_rate || audioStream.bit_rate || 0),
      codec: audioStream.codec_name || null,
      sampleRate: Number(audioStream.sample_rate || 0),
      channels: Number(audioStream.channels || 0),
      formatName: format.format_name || null,
      size: Number(format.size || 0)
    };
  }

  /**
   * Converts or re-tags audio into an MP3 file with ID3v2.3 metadata and optional cover art.
   */
  async convertToMp3({
    inputPath,
    outputPath,
    bitrate = '192k',
    metadata = {},
    coverPath = null,
    copyIfMp3 = false
  }) {
    const args = ['-y', '-i', inputPath];

    if (coverPath && fs.existsSync(coverPath)) {
      args.push('-i', coverPath);
    }

    if (coverPath && fs.existsSync(coverPath)) {
      args.push('-map', '0:a:0', '-map', '1:v:0');
      args.push('-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
    } else {
      args.push('-vn');
    }

    if (copyIfMp3) {
      args.push('-c:a', 'copy');
    } else {
      args.push('-c:a', 'libmp3lame', '-b:a', bitrate, '-ar', '44100');
    }

    args.push('-id3v2_version', '3', '-write_id3v1', '1');

    if (metadata.title) {
      args.push('-metadata', `title=${String(metadata.title)}`);
    }
    if (metadata.artist) {
      args.push('-metadata', `artist=${String(metadata.artist)}`);
    }
    if (metadata.album) {
      args.push('-metadata', `album=${String(metadata.album)}`);
    }
    if (metadata.comment) {
      args.push('-metadata', `comment=${String(metadata.comment)}`);
    }

    args.push(outputPath);

    try {
      await runExecFile(this.ffmpegBin, args, 120000);
    } catch (err) {
      if (copyIfMp3) {
        // Retry with clean libmp3lame transcode if stream-copy failed on malformed source frames
        return this.convertToMp3({
          inputPath,
          outputPath,
          bitrate,
          metadata,
          coverPath,
          copyIfMp3: false
        });
      }
      throw err;
    }
    return outputPath;
  }

  /**
   * Prepares a compact clip (default 15s MP3) for music recognition APIs.
   */
  async prepareRecognitionSample({ inputPath, outputPath, maxDurationSec = 15 }) {
    const args = [
      '-y',
      '-i',
      inputPath,
      '-t',
      String(maxDurationSec),
      '-vn',
      '-ac',
      '2',
      '-ar',
      '44100',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      outputPath
    ];

    await runExecFile(this.ffmpegBin, args, 45000);
    return outputPath;
  }

  /**
   * Resizes cover artwork into a <= 320x320 JPEG thumbnail suitable for Telegram sendAudio.
   */
  async prepareThumbnail({ inputPath, outputPath }) {
    const args = [
      '-y',
      '-i',
      inputPath,
      '-vf',
      'scale=320:320:force_original_aspect_ratio=decrease',
      '-frames:v',
      '1',
      '-q:v',
      '4',
      outputPath
    ];

    await runExecFile(this.ffmpegBin, args, 20000);
    return outputPath;
  }
}

module.exports = {
  FfmpegService,
  resolveBinary,
  runExecFile
};
