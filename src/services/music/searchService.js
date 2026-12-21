const { rankTracks, buildRelaxedQueries } = require('../../utils/fuzzy');
const { normalizeSearchText } = require('../../utils/text');
const { logger } = require('../../utils/logger');

class SearchService {
  constructor({ providerManager, repos, config }) {
    this.providerManager = providerManager;
    this.repos = repos;
    this.config = config;
  }

  _deduplicateTracks(tracks) {
    const map = new Map();
    for (const track of tracks) {
      const key = `${track.provider}::${normalizeSearchText(track.title)}::${normalizeSearchText(track.artist)}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, track);
      } else if (!existing.downloadable && track.downloadable) {
        map.set(key, track);
      }
    }
    return [...map.values()];
  }

  async _searchSingleProvider(entry, query, limit) {
    const { meta, instance } = entry;
    try {
      const results = await instance.search(query, {
        config: meta.config,
        envConfig: this.config,
        limit
      });
      this.repos.providers.recordUsage(meta.name, true, 'ok');
      return { provider: meta.name, tracks: results, error: null };
    } catch (err) {
      this.repos.providers.recordUsage(meta.name, false, 'error');
      logger.warn(`Music provider ${meta.name} search failed`, {
        source: 'searchService',
        provider: meta.name,
        error: err.message
      });
      return { provider: meta.name, tracks: [], error: err.message };
    }
  }

  async search(rawQuery, { userId = null, telegramId = null, limitPerProvider = 10, downloadableOnly = false } = {}) {
    const query = String(rawQuery || '').trim();
    const active = this.providerManager.getActiveProviders();

    if (active.length === 0) {
      return {
        query,
        normalizedQuery: normalizeSearchText(query),
        tracks: [],
        providerSummary: {},
        didYouMean: null
      };
    }

    const initialRuns = await Promise.all(
      active.map((entry) => this._searchSingleProvider(entry, query, limitPerProvider))
    );

    const allTracks = [];
    const providerSummary = {};
    let didYouMean = null;

    for (const run of initialRuns) {
      providerSummary[run.provider] = run.error ? `error: ${run.error}` : `${run.tracks.length} hits`;
      allTracks.push(...run.tracks);
    }

    const downloadableHits = allTracks.filter((t) => t.downloadable);

    // Intelligent fallback for partial or misspelled queries (e.g., "Blinding Light")
    const mbTracks = allTracks.filter((t) => t.provider === 'musicbrainz');
    if (mbTracks.length > 0) {
      const topMb = mbTracks[0];
      const topNorm = normalizeSearchText(`${topMb.title} ${topMb.artist}`);
      const queryNorm = normalizeSearchText(query);
      if (topNorm && topNorm !== queryNorm) {
        didYouMean = `${topMb.title} - ${topMb.artist}`;
      }
    }

    if (downloadableHits.length < 3) {
      const downloadableEntries = active.filter((e) => e.instance.supportsDownloads);
      const secondaryQueries = [];

      if (didYouMean) {
        secondaryQueries.push(didYouMean);
      }

      const relaxed = buildRelaxedQueries(query).filter((q) => q !== query);
      for (const rq of relaxed.slice(0, 1)) {
        secondaryQueries.push(rq);
      }

      if (downloadableEntries.length > 0 && secondaryQueries.length > 0) {
        const extraPromises = [];
        for (const sq of secondaryQueries) {
          for (const entry of downloadableEntries) {
            extraPromises.push(this._searchSingleProvider(entry, sq, 6));
          }
        }
        const extraRuns = await Promise.all(extraPromises);
        for (const run of extraRuns) {
          allTracks.push(...run.tracks);
        }
      }
    }

    let deduplicated = this._deduplicateTracks(allTracks);
    if (downloadableOnly) {
      deduplicated = deduplicated.filter((t) => t.downloadable);
    }

    const ranked = rankTracks(query, deduplicated);

    if (telegramId) {
      try {
        this.repos.searches.recordSearch({
          userId,
          telegramId,
          query,
          normalizedQuery: normalizeSearchText(query),
          resultsCount: ranked.length,
          providerSummary
        });
      } catch (err) {
        logger.warn('Failed to persist search history', { source: 'searchService', error: err.message });
      }
    }

    return {
      query,
      normalizedQuery: normalizeSearchText(query),
      tracks: ranked,
      providerSummary,
      didYouMean
    };
  }
}

module.exports = { SearchService };
