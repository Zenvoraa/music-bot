const { validateSearchQuery } = require('../../utils/validator');
const { formatDuration, formatBytes, escapeHtml } = require('../../utils/text');
const { buildSearchResultsKeyboard, buildTrackDetailKeyboard } = require('../keyboards/searchKeyboard');
const { buildBackHomeKeyboard } = require('../keyboards/mainKeyboard');
const { SETTING_KEYS } = require('../../config/constants');
const { logger } = require('../../utils/logger');
const { t, getCtxLang } = require('../../i18n');

function formatResultsSummary(searchState, page, perPage, lang = 'en') {
  const { query, tracks, didYouMean } = searchState;
  const totalPages = Math.max(1, Math.ceil(tracks.length / perPage));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const start = safePage * perPage;
  const slice = tracks.slice(start, start + perPage);

  let text = `${t(lang, 'resultsHeader', { query: escapeHtml(query) })}\n`;
  if (didYouMean) {
    text += `${t(lang, 'didYouMean', { match: escapeHtml(didYouMean) })}\n`;
  }
  text += `${t(lang, 'resultsMeta', { total: tracks.length, page: safePage + 1, totalPages })}\n\n`;

  slice.forEach((track, idx) => {
    const num = start + idx + 1;
    const dur = track.duration ? formatDuration(track.duration) : t(lang, 'unknownText');
    const status = track.downloadable ? t(lang, 'availableBadge') : t(lang, 'unavailableBadge');
    text += `<b>${num}. ${escapeHtml(track.title)}</b> — ${escapeHtml(track.artist)}\n`;
    if (track.album) {
      text += `   💿 ${t(lang, 'albumLabel')}: ${escapeHtml(track.album)}\n`;
    }
    text += `   ⏱ ${dur} • 🎧 ${escapeHtml(track.quality)} • ${status}\n`;
    text += `   📦 ${t(lang, 'sourceLabel')}: ${escapeHtml(track.providerName)}\n\n`;
  });

  text += t(lang, 'selectTrackHint');
  return text;
}

function formatTrackDetails(track, lang = 'en') {
  let text = `🎵 <b>${escapeHtml(track.title)}</b>\n`;
  text += `👤 <b>${t(lang, 'artistLabel')}:</b> ${escapeHtml(track.artist)}\n`;
  if (track.album) {
    text += `💿 <b>${t(lang, 'albumLabel')}:</b> ${escapeHtml(track.album)}\n`;
  }
  text += `⏱ <b>${t(lang, 'durationLabel')}:</b> ${track.duration ? formatDuration(track.duration) : t(lang, 'unknownText')}\n`;
  text += `🎧 <b>${t(lang, 'qualityLabel')}:</b> ${escapeHtml(track.quality)}\n`;
  if (track.fileSize) {
    text += `📦 <b>${t(lang, 'fileSizeLabel')}:</b> ${formatBytes(track.fileSize)}\n`;
  }
  text += `⬇️ <b>${t(lang, 'downloadLabel')}:</b> ${track.downloadable ? t(lang, 'permittedBadge') : t(lang, 'notDownloadableBadge')}\n`;
  text += `🏛 <b>${t(lang, 'sourceLabel')}:</b> ${escapeHtml(track.providerName)}\n`;
  if (track.license) {
    text += `📜 <b>${t(lang, 'licenseLabel')}:</b> ${escapeHtml(track.license)}\n`;
  }
  return text;
}

async function executeSearch(ctx, rawQuery, deps) {
  const { searchService, sessionStore, repos, config } = deps;
  const lang = getCtxLang(ctx);
  const validation = validateSearchQuery(rawQuery);
  if (!validation.valid) {
    await ctx.reply(`⚠️ ${validation.error}`);
    return;
  }

  sessionStore.clearStep(ctx.from.id);
  const loadingMsg = await ctx.reply(
    t(lang, 'searchingCatalogs', { query: escapeHtml(validation.value) }),
    { parse_mode: 'HTML' }
  );

  try {
    const result = await searchService.search(validation.value, {
      userId: ctx.state.dbUser?.id || null,
      telegramId: ctx.from.id
    });

    if (!result.tracks.length) {
      await ctx.telegram.editMessageText(
        ctx.chat.id,
        loadingMsg.message_id,
        undefined,
        t(lang, 'noTracksFound', { query: escapeHtml(validation.value) }),
        { parse_mode: 'HTML', ...buildBackHomeKeyboard(lang) }
      );
      return;
    }

    const searchState = {
      query: validation.value,
      tracks: result.tracks,
      didYouMean: result.didYouMean,
      page: 0
    };
    sessionStore.set(ctx.from.id, 'lastSearch', searchState);

    const perPage = repos.settings.getNumber(
      SETTING_KEYS.SEARCH_RESULTS_PER_PAGE,
      config.searchResultsPerPage || 5
    );

    const text = formatResultsSummary(searchState, 0, perPage, lang);
    const keyboard = buildSearchResultsKeyboard(searchState.tracks, 0, perPage, lang);

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      undefined,
      text,
      { parse_mode: 'HTML', ...keyboard }
    );
  } catch (err) {
    logger.error('Search execution failed', { source: 'searchHandler', error: err.message });
    await ctx.telegram.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      undefined,
      t(lang, 'searchError'),
      { ...buildBackHomeKeyboard(lang) }
    ).catch(() => {});
  }
}

function registerSearchHandlers(bot, deps) {
  const { sessionStore, repos, config } = deps;

  bot.action(/^page:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const lang = getCtxLang(ctx);
    const page = Number(ctx.match[1]);
    const searchState = sessionStore.get(ctx.from.id, 'lastSearch');

    if (!searchState || !searchState.tracks?.length) {
      await ctx.reply(t(lang, 'searchSessionExpired'));
      return;
    }

    searchState.page = page;
    sessionStore.set(ctx.from.id, 'lastSearch', searchState);

    const perPage = repos.settings.getNumber(
      SETTING_KEYS.SEARCH_RESULTS_PER_PAGE,
      config.searchResultsPerPage || 5
    );

    const text = formatResultsSummary(searchState, page, perPage, lang);
    const keyboard = buildSearchResultsKeyboard(searchState.tracks, page, perPage, lang);

    try {
      await ctx.editMessageText(text, { parse_mode: 'HTML', ...keyboard });
    } catch {
      await ctx.reply(text, { parse_mode: 'HTML', ...keyboard });
    }
  });

  bot.action(/^trk:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const lang = getCtxLang(ctx);
    const index = Number(ctx.match[1]);
    const searchState = sessionStore.get(ctx.from.id, 'lastSearch');

    if (!searchState || !searchState.tracks?.[index]) {
      await ctx.reply(t(lang, 'searchSessionExpired'));
      return;
    }

    const track = searchState.tracks[index];
    const text = formatTrackDetails(track, lang);
    const keyboard = buildTrackDetailKeyboard(track, index, searchState.page || 0, lang);

    if (track.artworkUrl) {
      try {
        await ctx.replyWithPhoto(track.artworkUrl, {
          caption: text,
          parse_mode: 'HTML',
          ...keyboard
        });
        return;
      } catch {
        // Fallback to text message if Telegram fails to fetch external cover URL
      }
    }

    try {
      await ctx.editMessageText(text, { parse_mode: 'HTML', ...keyboard });
    } catch {
      await ctx.reply(text, { parse_mode: 'HTML', ...keyboard });
    }
  });

  bot.action(/^dl_unavail:(\d+)$/, async (ctx) => {
    const lang = getCtxLang(ctx);
    await ctx.answerCbQuery(t(lang, 'downloadUnavailableAlert'), { show_alert: true }).catch(() => {});
  });
}

module.exports = {
  registerSearchHandlers,
  executeSearch,
  formatTrackDetails,
  formatResultsSummary
};
