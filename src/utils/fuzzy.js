const Fuse = require('fuse.js');
const { normalizeSearchText } = require('./text');

/**
 * Computes Damerau-Levenshtein similarity in [0, 1].
 */
function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }

  return prev[b.length];
}

function stringSimilarity(a, b) {
  const na = normalizeSearchText(a);
  const nb = normalizeSearchText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  const dist = levenshteinDistance(na, nb);
  return Math.max(0, 1 - dist / maxLen);
}

function tokenOverlapScore(queryStr, targetStr) {
  const qTokens = normalizeSearchText(queryStr).split(' ').filter(Boolean);
  const tTokens = normalizeSearchText(targetStr).split(' ').filter(Boolean);
  if (!qTokens.length || !tTokens.length) return 0;

  let totalScore = 0;
  for (const qt of qTokens) {
    let bestToken = 0;
    for (const tt of tTokens) {
      if (tt === qt) {
        bestToken = 1;
        break;
      }
      if (tt.startsWith(qt) || qt.startsWith(tt)) {
        bestToken = Math.max(bestToken, 0.88);
      } else {
        bestToken = Math.max(bestToken, stringSimilarity(qt, tt));
      }
    }
    totalScore += bestToken;
  }

  return totalScore / qTokens.length;
}

/**
 * Ranks and deduplicates tracks using Fuse.js + token overlap + edit similarity.
 */
function rankTracks(query, tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return tracks;

  const prepared = tracks.map((track) => ({
    track,
    normTitle: normalizeSearchText(track.title),
    normArtist: normalizeSearchText(track.artist),
    normAlbum: normalizeSearchText(track.album || ''),
    combined: normalizeSearchText(`${track.title} ${track.artist}`)
  }));

  const fuse = new Fuse(prepared, {
    includeScore: true,
    shouldSort: false,
    threshold: 0.6,
    ignoreLocation: true,
    keys: [
      { name: 'normTitle', weight: 0.45 },
      { name: 'normArtist', weight: 0.30 },
      { name: 'combined', weight: 0.20 },
      { name: 'normAlbum', weight: 0.05 }
    ]
  });

  const fuseResults = new Map();
  for (const res of fuse.search(normQuery)) {
    fuseResults.set(res.item.track, 1 - (res.score ?? 1));
  }

  const scored = prepared.map((item) => {
    const fuseScore = fuseResults.get(item.track) || 0;
    const titleSim = stringSimilarity(normQuery, item.normTitle);
    const artistSim = stringSimilarity(normQuery, item.normArtist);
    const combinedSim = stringSimilarity(normQuery, item.combined);
    const overlap = Math.max(
      tokenOverlapScore(normQuery, item.normTitle),
      tokenOverlapScore(normQuery, item.combined)
    );

    // Substring exact match bonus
    const substringBonus =
      item.normTitle.includes(normQuery) || item.combined.includes(normQuery) ? 0.15 : 0;

    // Slight preference for tracks that are actually downloadable
    const downloadableBonus = item.track.downloadable ? 0.06 : 0;

    const score =
      fuseScore * 0.3 +
      Math.max(titleSim, artistSim, combinedSim) * 0.3 +
      overlap * 0.4 +
      substringBonus +
      downloadableBonus;

    return {
      ...item.track,
      _matchScore: Number(score.toFixed(4))
    };
  });

  scored.sort((a, b) => b._matchScore - a._matchScore);
  return scored;
}

/**
 * Generates relaxed query variations when an initial search has too few hits
 * (e.g., "Blinding Light" -> ["Blinding Light", "Blinding", "Light"]).
 */
function buildRelaxedQueries(rawQuery) {
  const norm = normalizeSearchText(rawQuery);
  if (!norm) return [];

  const tokens = norm.split(' ').filter((t) => t.length >= 2);
  const queries = new Set([rawQuery.trim()]);

  if (tokens.length > 1) {
    // Drop trailing 's' or singularize tokens for broad API recall
    const stemmed = tokens.map((t) => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t));
    queries.add(stemmed.join(' '));
    // Add longest distinctive token(s)
    const byLength = [...tokens].sort((a, b) => b.length - a.length);
    if (byLength[0].length >= 4) {
      queries.add(byLength[0]);
    }
    if (tokens.length >= 3) {
      queries.add(byLength.slice(0, 2).join(' '));
    }
  }

  return [...queries].filter(Boolean);
}

module.exports = {
  levenshteinDistance,
  stringSimilarity,
  tokenOverlapScore,
  rankTracks,
  buildRelaxedQueries
};
