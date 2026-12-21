const { Markup } = require('telegraf');
const { createTempPath, cleanupPaths } = require('../../utils/tempFiles');
const { downloadFileWithLimits } = require('../../services/music/downloadService');
const { escapeHtml } = require('../../utils/text');
const { buildSearchResultsKeyboard } = require('../keyboards/searchKeyboard');
const { buildBackHomeKeyboard } = require('../keyboards/mainKeyboard');
const { formatResultsSummary } = require('./searchHandler');
const { SETTING_KEYS } = require('../../config/constants');
const { logger } = require('../../utils/logger');
const { t, getCtxLang } = require('../../i18n');

function extractAudioAttachment(message) {
  if (!message) return null;
  if (message.voice) {
    return {
      fileId: message.voice.file_id,
      fileSize: message.voice.file_size || 0,
      sourceType: 'voice',
      ext: '.ogg'
    };
  }
  if (message.audio) {
    return {
      fileId: message.audio.file_id,
      fileSize: message.audio.file_size || 0,
      sourceType: 'audio',
      ext: '.mp3'
    };
  }
  if (message.video_note) {
    return {
      fileId: message.video_note.file_id,
      fileSize: message.video_note.file_size || 0,
      sourceType: 'video_note',
      ext: '.mp4'
    };
  }
  if (message.document && String(message.document.mime_type || '').startsWith('audio/')) {
    return {
      fileId: message.document.file_id,
      fileSize: message.document.file_size || 0,
      sourceType: 'document',
      ext: '.audio'
    };
  }
  return null;
}

function registerVoiceHandlers(bot, deps) {
  const { recognitionService, searchService, sessionStore, repos, config } = deps;

  const handleAudioMessage = async (ctx) => {
    const attachment = extractAudioAttachment(ctx.message);
    if (!attachment) return;

    const lang = getCtxLang(ctx);
    sessionStore.clearStep(ctx.from.id);

    const maxInputBytes = 25 * 1024 * 1024;
    if (attachment.fileSize > maxInputBytes) {
      await ctx.reply(t(lang, 'audioTooLarge'));
      return;
    }

    const statusMsg = await ctx.reply(t(lang, 'analyzingAudio'));
    const tempInput = createTempPath(config.tempDir, 'tg-voice', attachment.ext);

    try {
      const fileLink = await ctx.telegram.getFileLink(attachment.fileId);
      await downloadFileWithLimits({
        url: fileLink.href,
        destPath: tempInput,
        timeoutMs: 30000,
        maxBytes: maxInputBytes
      });

      const recognition = await recognitionService.recognizeAudioFile({
        inputPath: tempInput,
        sourceType: attachment.sourceType,
        userId: ctx.state.dbUser?.id || null,
        telegramId: ctx.from.id
      });

      if (!recognition.configured) {
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          statusMsg.message_id,
          undefined,
          t(lang, 'recognitionNotConfigured'),
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
              [Markup.button.callback(t(lang, 'btnSearchManually'), 'menu:search')],
              [Markup.button.callback(t(lang, 'mainMenuBtn'), 'menu:home')]
            ])
          }
        );
        return;
      }

      if (!recognition.recognized) {
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          statusMsg.message_id,
          undefined,
          t(lang, 'recognitionFailed'),
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
              [Markup.button.callback(t(lang, 'btnSearchManually'), 'menu:search')],
              [Markup.button.callback(t(lang, 'mainMenuBtn'), 'menu:home')]
            ])
          }
        );
        return;
      }

      const recognizedQuery = `${recognition.title} ${recognition.artist}`.trim();
      const albumLine = recognition.album
        ? `💿 <b>${t(lang, 'albumLabel')}:</b> ${escapeHtml(recognition.album)}\n`
        : '';

      await ctx.telegram.editMessageText(
        ctx.chat.id,
        statusMsg.message_id,
        undefined,
        t(lang, 'recognitionSuccessHeader', {
          title: escapeHtml(recognition.title),
          artist: escapeHtml(recognition.artist),
          albumLine
        }),
        { parse_mode: 'HTML' }
      );

      const searchResult = await searchService.search(recognizedQuery, {
        userId: ctx.state.dbUser?.id || null,
        telegramId: ctx.from.id
      });

      const downloadableTracks = searchResult.tracks.filter((tItem) => tItem.downloadable);
      const tracksToShow = downloadableTracks.length > 0 ? downloadableTracks : searchResult.tracks;

      if (!tracksToShow.length) {
        await ctx.reply(
          t(lang, 'recognitionNoFreeDownload', {
            title: escapeHtml(recognition.title),
            artist: escapeHtml(recognition.artist)
          }),
          { parse_mode: 'HTML', ...buildBackHomeKeyboard(lang) }
        );
        return;
      }

      const searchState = {
        query: recognizedQuery,
        tracks: tracksToShow,
        didYouMean: null,
        page: 0
      };
      sessionStore.set(ctx.from.id, 'lastSearch', searchState);

      const perPage = repos.settings.getNumber(
        SETTING_KEYS.SEARCH_RESULTS_PER_PAGE,
        config.searchResultsPerPage || 5
      );

      await ctx.reply(
        formatResultsSummary(searchState, 0, perPage, lang),
        {
          parse_mode: 'HTML',
          ...buildSearchResultsKeyboard(tracksToShow, 0, perPage, lang)
        }
      );
    } catch (err) {
      logger.error('Voice recognition workflow failed', {
        source: 'voiceHandler',
        error: err.message
      });

      await ctx.telegram.editMessageText(
        ctx.chat.id,
        statusMsg.message_id,
        undefined,
        t(lang, 'recognitionError'),
        {
          ...Markup.inlineKeyboard([
            [Markup.button.callback(t(lang, 'btnSearchManually'), 'menu:search')],
            [Markup.button.callback(t(lang, 'mainMenuBtn'), 'menu:home')]
          ])
        }
      ).catch(() => {});
    } finally {
      await cleanupPaths([tempInput]);
    }
  };

  bot.on('voice', handleAudioMessage);
  bot.on('audio', handleAudioMessage);
  bot.on('video_note', handleAudioMessage);
  bot.on('document', async (ctx, next) => {
    if (extractAudioAttachment(ctx.message)) {
      return handleAudioMessage(ctx);
    }
    return next();
  });
}

module.exports = {
  registerVoiceHandlers,
  extractAudioAttachment
};
