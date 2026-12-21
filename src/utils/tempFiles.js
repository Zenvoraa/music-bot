const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

function createTempPath(tempDir, prefix = 'audio', ext = '.tmp') {
  ensureDir(tempDir);
  const rand = crypto.randomBytes(6).toString('hex');
  const safeExt = ext.startsWith('.') ? ext : `.${ext}`;
  return path.join(tempDir, `${prefix}-${Date.now()}-${rand}${safeExt}`);
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      // Ignore transient unlink errors on Windows/locked handles
    }
  }
}

async function cleanupPaths(paths = []) {
  await Promise.all(paths.filter(Boolean).map((p) => safeUnlink(p)));
}

async function sweepOldTempFiles(tempDir, maxAgeMs = 30 * 60 * 1000) {
  try {
    ensureDir(tempDir);
    const entries = await fs.promises.readdir(tempDir, { withFileTypes: true });
    const now = Date.now();
    let removed = 0;

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(tempDir, entry.name);
      try {
        const stat = await fs.promises.stat(fullPath);
        if (now - stat.mtimeMs > maxAgeMs) {
          await safeUnlink(fullPath);
          removed += 1;
        }
      } catch {
        // Ignore stat/unlink errors
      }
    }
    return removed;
  } catch {
    return 0;
  }
}

module.exports = {
  ensureDir,
  createTempPath,
  safeUnlink,
  cleanupPaths,
  sweepOldTempFiles
};
