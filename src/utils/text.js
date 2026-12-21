const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function normalizeDigits(text) {
  return text
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

/**
 * Normalizes both English and Persian/Arabic text for resilient search & fuzzy matching.
 */
function normalizeSearchText(input) {
  if (!input || typeof input !== 'string') return '';

  let text = normalizeDigits(input)
    .normalize('NFKD')
    // Remove combining diacritics (Latin accents + Arabic tashkeel)
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    // Normalize Arabic/Persian characters
    .replace(/[يیىئ]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[أإآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    // Replace ZWNJ and punctuation with spaces
    .replace(/[\u200c\u200d\u0640]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

function containsPersian(text) {
  return /[\u0600-\u06FF]/.test(text || '');
}

/**
 * Splits a user query like "Blinding Lights - The Weeknd" or "The Weeknd - Blinding Lights"
 * into structured hints while preserving the full normalized query.
 */
function parseMusicQuery(rawQuery) {
  const cleaned = String(rawQuery || '').trim().replace(/\s+/g, ' ');
  const normalized = normalizeSearchText(cleaned);

  let partA = '';
  let partB = '';

  const dashMatch = cleaned.match(/^(.+?)\s*[-–—|]\s*(.+)$/);
  if (dashMatch) {
    partA = dashMatch[1].trim();
    partB = dashMatch[2].trim();
  } else {
    const byMatch = cleaned.match(/^(.+?)\s+(?:by|از)\s+(.+)$/i);
    if (byMatch) {
      partA = byMatch[1].trim();
      partB = byMatch[2].trim();
    }
  }

  return {
    raw: cleaned,
    normalized,
    tokens: normalized ? normalized.split(' ') : [],
    hasPersian: containsPersian(cleaned),
    partA,
    partB
  };
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  const size = Number(bytes) || 0;
  if (size <= 0) return 'Unknown';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncateText(text, maxLen = 40) {
  const str = String(text || '').trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, Math.max(1, maxLen - 1))}…`;
}

module.exports = {
  normalizeDigits,
  normalizeSearchText,
  containsPersian,
  parseMusicQuery,
  formatDuration,
  formatBytes,
  escapeHtml,
  truncateText
};
