const { Markup } = require('telegraf');
const { formatDuration, truncateText } = require('../../utils/text');
const { t } = require('../../i18n');

function buildSearchResultsKeyboard(tracks, page = 0, perPage = 5, lang = 'en') {
  const totalPages = Math.max(1, Math.ceil(tracks.length / perPage));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const start = safePage * perPage;
  const slice = tracks.slice(start, start + perPage);

  const rows = [];

  slice.forEach((track, i) => {
    const globalIndex = start + i;
    const duration = track.duration ? ` (${formatDuration(track.duration)})` : '';
    const icon = track.downloadable ? '🎵' : 'ℹ️';
    const label = `${icon} ${truncateText(`${track.title} - ${track.artist}`, 42)}${duration}`;

    rows.push([Markup.button.callback(label, `trk:${globalIndex}`)]);

    if (track.downloadable) {
      rows.push([Markup.button.callback(t(lang, 'btnDownloadMp3'), `dl:${globalIndex}`)]);
    }
  });

  const navRow = [];
  if (safePage > 0) {
    navRow.push(Markup.button.callback(t(lang, 'btnPrevPage'), `page:${safePage - 1}`));
  }
  if (safePage < totalPages - 1) {
    navRow.push(Markup.button.callback(t(lang, 'btnMoreResults'), `page:${safePage + 1}`));
  }
  if (navRow.length > 0) {
    rows.push(navRow);
  }

  rows.push([
    Markup.button.callback(t(lang, 'btnNewSearch'), 'menu:search'),
    Markup.button.callback(t(lang, 'backBtn'), 'menu:home')
  ]);

  return Markup.inlineKeyboard(rows);
}

function buildTrackDetailKeyboard(track, index, currentPage = 0, lang = 'en') {
  const rows = [];

  if (track.downloadable) {
    rows.push([Markup.button.callback(t(lang, 'btnDownloadMp3'), `dl:${index}`)]);
  } else {
    rows.push([Markup.button.callback(t(lang, 'btnDownloadUnavailable'), `dl_unavail:${index}`)]);
  }

  if (track.externalUrl) {
    rows.push([Markup.button.url(t(lang, 'btnViewSource'), track.externalUrl)]);
  }

  rows.push([
    Markup.button.callback(t(lang, 'btnBackToResults'), `page:${currentPage}`),
    Markup.button.callback(t(lang, 'mainMenuBtn'), 'menu:home')
  ]);

  return Markup.inlineKeyboard(rows);
}

module.exports = {
  buildSearchResultsKeyboard,
  buildTrackDetailKeyboard
};
