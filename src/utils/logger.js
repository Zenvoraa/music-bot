const fs = require('fs');
const path = require('path');

const LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const SENSITIVE_KEY_PATTERN = /(token|secret|password|apikey|api_key|client_id|access_key|authorization|key)/i;

function sanitizeMeta(value, depth = 0) {
  if (depth > 5) return '[Truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Redact Telegram bot token patterns
    return value.replace(/\b\d{6,12}:[A-Za-z0-9_-]{25,}\b/g, '[REDACTED_TOKEN]');
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeMeta(value.message, depth + 1),
      code: value.code,
      stack: value.stack
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMeta(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k) && typeof v === 'string' && v.length > 0) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeMeta(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

class Logger {
  constructor(options = {}) {
    this.level = LEVELS[options.level] || LEVELS.info;
    this.logDir = options.logDir || path.resolve(process.cwd(), 'logs');
    this.enableFile = options.enableFile !== false;
    this.dbErrorSink = null;

    if (this.enableFile) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  setLevel(level) {
    if (LEVELS[level]) {
      this.level = LEVELS[level];
    }
  }

  setDbErrorSink(fn) {
    this.dbErrorSink = fn;
  }

  _write(levelName, message, meta = {}) {
    const levelValue = LEVELS[levelName] || LEVELS.info;
    if (levelValue < this.level) return;

    const timestamp = new Date().toISOString();
    const safeMessage = sanitizeMeta(String(message));
    const safeMeta = sanitizeMeta(meta);

    const entry = {
      timestamp,
      level: levelName,
      message: safeMessage,
      ...(safeMeta && Object.keys(safeMeta).length > 0 ? { meta: safeMeta } : {})
    };

    const line = JSON.stringify(entry);
    if (levelName === 'error') {
      console.error(line);
    } else if (levelName === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }

    if (this.enableFile) {
      try {
        const day = timestamp.slice(0, 10);
        const filePath = path.join(this.logDir, `bot-${day}.log`);
        fs.appendFileSync(filePath, `${line}\n`, 'utf8');
      } catch {
        // Ignore file write errors to avoid crashing the application
      }
    }

    if ((levelName === 'error' || levelName === 'warn') && typeof this.dbErrorSink === 'function') {
      try {
        this.dbErrorSink({
          level: levelName,
          source: safeMeta?.source || 'app',
          message: safeMessage,
          details: JSON.stringify(safeMeta || {})
        });
      } catch {
        // Never allow logging sink failures to cascade
      }
    }
  }

  debug(message, meta) {
    this._write('debug', message, meta);
  }

  info(message, meta) {
    this._write('info', message, meta);
  }

  warn(message, meta) {
    this._write('warn', message, meta);
  }

  error(message, meta) {
    this._write('error', message, meta);
  }
}

const defaultLogger = new Logger({
  level: process.env.LOG_LEVEL || 'info',
  enableFile: process.env.NODE_ENV !== 'test'
});

module.exports = {
  Logger,
  logger: defaultLogger,
  sanitizeMeta
};
