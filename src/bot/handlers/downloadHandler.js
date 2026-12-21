const path = require('path');
const { formatDuration, formatBytes, escapeHtml } = require('../../utils/text');
const { logger } = require('../../utils/logger');
const { t, getCtxLang } = require('../../i18n');

function sanitizeFilename(name) {
  return String(name || 'track')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'track';
}

function formatUserFriendlyDownloadError(err, lang = 'en') {
  const msg = String(err?.message || '');
  if (/ECONNRESET|socket hang up|EPIPE/i.test(msg)) {
    return t(lang, 'downloadResetError');
  }
  if (/ETIMEDOUT|timeout|timed out/i.test(msg)) {
    return t(lang, 'downloadTimeoutError');
  }
  if (/does not permit full MP3 downloading/i.test(msg) || /exceeds/i.test(msg)) {
    return msg;
  }
  return t(lang, 'downloadGenericError');
}

async function sendAudioWithRetry(ctx, sourceOpts, audioExtra, maxRetries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await ctx.replyWithAudio(
        { source: sourceOpts.mp3Path, filename: sourceOpts.filename },
        {
          ...audioExtra,
          ...(sourceOpts.thumbPath
            ? { thumbnail: { source: sourceOpts.thumbPath, filename: path.basename(sourceOpts.thumbPath) } }
            : {})
        }
      );
    } catch (err) {
      lastErr = err;
      const isTransient = /ECONNRESET|ETIMEDOUT|EAI_AGAIN|EPIPE|socket hang up|network/i.test(err.message || '');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function registerDownloadHandlers(bot, deps) {
  const { downloadService, sessionStore } = deps;

  bot.action(/^dl:(\d+)$/, async (ctx) => {
    const lang = getCtxLang(ctx);
    const index = Number(ctx.match[1]);
    const searchState = sessionStore.get(ctx.from.id, 'lastSearch');

    if (!searchState || !searchState.tracks?.[index]) {
      await ctx.answerCbQuery(t(lang, 'searchSessionExpired'), { show_alert: true }).catch(() => {});
      return;
    }

    const track = searchState.tracks[index];
    if (!track.downloadable || !track.downloadUrl) {
      await ctx.answerCbQuery(t(lang, 'downloadNotPermittedCb'), { show_alert: true }).catch(() => {});
      return;
    }

    await ctx.answerCbQuery(t(lang, 'preparingDownloadCb')).catch(() => {});
    const statusMsg = await ctx.reply(
      t(lang, 'preparingDownloadMsg', {
        title: escapeHtml(track.title),
        artist: escapeHtml(track.artist)
      }),
      { parse_mode: 'HTML' }
    );

    // Run download + FFmpeg + upload asynchronously so Telegraf polling is never blocked
    (async () => {
      let prepared = null;
      try {
        await ctx.sendChatAction('upload_audio').catch(() => {});

        prepared = await downloadService.prepareTrackForDelivery(track, {
          userId: ctx.state.dbUser?.id || null,
          telegramId: ctx.from.id
        });

        const filename = `${sanitizeFilename(prepared.track.artist)} - ${sanitizeFilename(prepared.track.title)}.mp3`;
        const caption =
          `🎵 <b>${escapeHtml(prepared.track.title)}</b>\n` +
          `👤 <b>${t(lang, 'artistLabel')}:</b> ${escapeHtml(prepared.track.artist)}\n` +
          (prepared.track.album ? `💿 <b>${t(lang, 'albumLabel')}:</b> ${escapeHtml(prepared.track.album)}\n` : '') +
          `⏱ <b>${t(lang, 'durationLabel')}:</b> ${formatDuration(prepared.duration)}\n` +
          `📦 <b>${t(lang, 'fileSizeLabel')}:</b> ${formatBytes(prepared.fileSize)}\n` +
          `🎧 <b>${t(lang, 'qualityLabel')}:</b> ${escapeHtml(prepared.quality || 'MP3')}\n` +
          `🏛 <b>${t(lang, 'sourceLabel')}:</b> ${escapeHtml(prepared.track.providerName)}`;

        const audioExtra = {
          title: prepared.track.title,
          performer: prepared.track.artist,
          duration: prepared.duration || undefined,
          caption,
          parse_mode: 'HTML'
        };

        await sendAudioWithRetry(ctx, {
          mp3Path: prepared.mp3Path,
          thumbPath: prepared.thumbPath,
          filename
        }, audioExtra);

        await ctx.telegram.deleteMessage(ctx.chat.id, statusMsg.message_id).catch(() => {});
      } catch (err) {
        logger.error('Track download/delivery failed', {
          source: 'downloadHandler',
          trackId: track.id,
          provider: track.provider,
          error: err.message
        });

        const friendlyMsg = formatUserFriendlyDownloadError(err, lang);
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          statusMsg.message_id,
          undefined,
          `❌ ${escapeHtml(friendlyMsg)}`,
          { parse_mode: 'HTML' }
        ).catch(() => {});
      } finally {
        if (prepared && typeof prepared.cleanup === 'function') {
          await prepared.cleanup();
        }
      }
    })();
  });
}

module.exports = {
  registerDownloadHandlers,
  sanitizeFilename
};
