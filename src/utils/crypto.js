const crypto = require('crypto');

function deriveKey(secret) {
  const material = secret && secret.length > 0
    ? secret
    : `${process.env.ENCRYPTION_KEY || process.env.BOT_TOKEN || 'local-dev-fallback-key'}:music-bot-v1`;
  return crypto.createHash('sha256').update(material).digest();
}

function encryptSecret(plainText, secret) {
  if (!plainText) return '';
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptSecret(payload, secret) {
  if (!payload || typeof payload !== 'string') return '';
  if (!payload.startsWith('enc:v1:')) return payload;
  const parts = payload.split(':');
  if (parts.length !== 5) return '';
  const iv = Buffer.from(parts[2], 'base64');
  const tag = Buffer.from(parts[3], 'base64');
  const encrypted = Buffer.from(parts[4], 'base64');
  const key = deriveKey(secret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

function maskSecret(value) {
  if (!value || typeof value !== 'string') return 'Not configured';
  const trimmed = value.trim();
  if (trimmed.length <= 6) return '******';
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-3)}`;
}

module.exports = {
  encryptSecret,
  decryptSecret,
  maskSecret
};
