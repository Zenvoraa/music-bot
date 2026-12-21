function validateSearchQuery(text) {
  if (typeof text !== 'string') {
    return { valid: false, error: 'Search query must be text.' };
  }
  const trimmed = text.trim();
  if (trimmed.length < 2) {
    return { valid: false, error: 'Please enter at least 2 characters to search.' };
  }
  if (trimmed.length > 150) {
    return { valid: false, error: 'Search query is too long (maximum 150 characters).' };
  }
  return { valid: true, value: trimmed };
}

function validateTelegramId(input) {
  const str = String(input || '').trim();
  if (!/^\d{4,20}$/.test(str)) {
    return { valid: false, error: 'Please provide a valid numeric Telegram user ID.' };
  }
  return { valid: true, value: Number(str) };
}

function validateChannelIdentifier(input) {
  const str = String(input || '').trim();
  if (/^@[A-Za-z0-9_]{4,64}$/.test(str)) {
    return { valid: true, channelId: str, username: str.slice(1) };
  }
  if (/^-100\d{6,16}$/.test(str)) {
    return { valid: true, channelId: str, username: null };
  }
  // Support t.me/username links
  const linkMatch = str.match(/^(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]{4,64})\/?$/i);
  if (linkMatch) {
    return { valid: true, channelId: `@${linkMatch[1]}`, username: linkMatch[1] };
  }
  return {
    valid: false,
    error: 'Invalid channel format. Use @channelusername, t.me/channelusername, or -1001234567890.'
  };
}

function validatePositiveNumber(input, min = 1, max = 1000) {
  const num = Number(String(input || '').trim());
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    return { valid: false, error: `Please enter a whole number between ${min} and ${max}.` };
  }
  return { valid: true, value: num };
}

module.exports = {
  validateSearchQuery,
  validateTelegramId,
  validateChannelIdentifier,
  validatePositiveNumber
};
