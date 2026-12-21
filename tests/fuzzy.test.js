const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSearchText, parseMusicQuery, formatDuration, formatBytes } = require('../src/utils/text');
const { rankTracks, buildRelaxedQueries, stringSimilarity } = require('../src/utils/fuzzy');

test('normalizeSearchText handles English, Persian, Arabic variants, digits, and ZWNJ', () => {
  assert.equal(normalizeSearchText('  Blinding   Lights!! '), 'blinding lights');
  // Arabic yeh/kaf + ZWNJ + Persian digits -> unified Persian normalized form
  assert.equal(normalizeSearchText('شب\u200cهای تهراني ۱۲۳'), 'شب های تهرانی 123');
});

test('parseMusicQuery separates Title - Artist and Persian queries', () => {
  const parsed = parseMusicQuery('Blinding Lights - The Weeknd');
  assert.equal(parsed.partA, 'Blinding Lights');
  assert.equal(parsed.partB, 'The Weeknd');
  assert.equal(parsed.hasPersian, false);

  const fa = parseMusicQuery('ربنا - محمدرضا شجریان');
  assert.equal(fa.hasPersian, true);
  assert.equal(fa.partA, 'ربنا');
  assert.equal(fa.partB, 'محمدرضا شجریان');
});

test('rankTracks matches partial/misspelled "Blinding Light" to "Blinding Lights - The Weeknd"', () => {
  const candidates = [
    { id: '1', provider: 'jamendo', title: 'Midnight Sun', artist: 'Aurora', downloadable: true },
    { id: '2', provider: 'musicbrainz', title: 'Blinding Lights', artist: 'The Weeknd', downloadable: false },
    { id: '3', provider: 'jamendo', title: 'Light Years', artist: 'Solaris', downloadable: true }
  ];

  const ranked = rankTracks('Blinding Light', candidates);
  assert.equal(ranked[0].title, 'Blinding Lights');
  assert.equal(ranked[0].artist, 'The Weeknd');
  assert.ok(stringSimilarity('Blinding Light', 'Blinding Lights') > 0.85);
});

test('rankTracks works with Persian titles with or without ZWNJ', () => {
  const candidates = [
    { id: '1', provider: 'internet_archive', title: 'مرغ سحر', artist: 'محمدرضا شجریان', downloadable: true },
    { id: '2', provider: 'internet_archive', title: 'شب‌های تهران', artist: 'هنرمند نمونه', downloadable: true }
  ];

  const ranked = rankTracks('شب های تهراني', candidates);
  assert.equal(ranked[0].id, '2');
});

test('buildRelaxedQueries produces useful fallback tokens', () => {
  const queries = buildRelaxedQueries('Blinding Lights');
  assert.ok(queries.includes('Blinding Lights'));
  assert.ok(queries.some((q) => q.includes('Blinding')));
});

test('formatting helpers format duration and bytes cleanly', () => {
  assert.equal(formatDuration(200), '3:20');
  assert.equal(formatDuration(3665), '1:01:05');
  assert.equal(formatBytes(1024 * 1024 * 4.5), '4.50 MB');
});
