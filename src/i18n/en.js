module.exports = {
  langName: 'English',
  chooseLanguageTitle:
    '🌐 <b>Welcome! Please choose your language</b>\n' +
    '🌐 <b>خوش آمدید! لطفاً زبان خود را انتخاب کنید:</b>',
  langBtnFa: '🇮🇷 فارسی (Persian)',
  langBtnEn: '🇬🇧 English',
  languageUpdated: '✅ Language set to <b>English</b>.',

  welcomeTitle: '🎵 <b>Music Downloader Bot</b>',
  defaultWelcomeBody:
    'Welcome to Music Downloader!\n\nSearch for your favorite music or send a voice recording to identify a song.',

  menuSearch: '🔍 Search Music',
  menuIdentify: '🎙️ Identify Music',
  menuHelp: '❓ Help',
  menuAbout: 'ℹ️ About',
  menuLanguage: '🌐 زبان / Language',
  backToMenu: '⬅️ Back to Menu',
  mainMenuBtn: '🏠 Main Menu',
  backBtn: '⬅️ Back',

  searchPromptTitle: '🔍 <b>Search Music</b>',
  searchPromptBody:
    'Type a song title, artist name, or <code>Title - Artist</code> (supports English &amp; Persian and fuzzy matching):',
  searchQuickPrompt:
    '🔍 Send the song title, artist name, or <code>Title - Artist</code> you want to search for (English or Persian):',
  searchingCatalogs: '🔍 Searching free music catalogs for <b>{query}</b>...',
  noTracksFound:
    '😔 No tracks found for <b>{query}</b>.\n\nTry a different spelling, artist name, or English/Persian title.',
  searchError: '❌ An error occurred while searching music catalogs. Please try again in a moment.',
  searchSessionExpired: '⚠️ Your search session expired. Please enter a new search query.',
  resultsHeader: '🔎 <b>Search Results for:</b> <code>{query}</code>',
  didYouMean: '💡 <i>Closest catalog match:</i> <b>{match}</b>',
  resultsMeta: 'Found <b>{total}</b> track(s) • Page {page}/{totalPages}',
  selectTrackHint: 'Select a track below to view details or download:',

  albumLabel: 'Album',
  artistLabel: 'Artist',
  durationLabel: 'Duration',
  qualityLabel: 'Quality',
  fileSizeLabel: 'File Size',
  downloadLabel: 'Download',
  sourceLabel: 'Source',
  licenseLabel: 'License',
  availableBadge: '✅ MP3 Available',
  unavailableBadge: 'ℹ️ Metadata/Stream Only',
  permittedBadge: '✅ Permitted & Available',
  notDownloadableBadge: '❌ Not available for download',
  unknownText: 'Unknown',

  btnDownloadMp3: '⬇️ Download MP3',
  btnDownloadUnavailable: '🚫 Download Unavailable (Metadata/Stream Only)',
  btnViewSource: '🌐 View Source / License',
  btnBackToResults: '⬅️ Back to Results',
  btnPrevPage: '⬅️ Previous',
  btnMoreResults: '➡️ More Results',
  btnNewSearch: '🔍 New Search',
  btnSearchManually: '🔍 Search Manually',

  downloadUnavailableAlert:
    'This track is metadata/stream-only and its license or provider does not allow MP3 downloading.',
  preparingDownloadCb: 'Preparing MP3 download...',
  preparingDownloadMsg: '⏳ Downloading &amp; preparing MP3 for <b>{title} — {artist}</b>...',
  downloadNotPermittedCb: 'Download is not permitted for this track.',
  downloadResetError:
    'Network connection was reset while uploading the MP3 to Telegram. Please check your internet/VPN connection and try again.',
  downloadTimeoutError: 'The download or upload timed out. Please try again in a moment.',
  downloadGenericError: 'Could not download or send this MP3 right now. Please try another track or retry shortly.',

  identifyPromptTitle: '🎙️ <b>Identify Music</b>',
  identifyPromptBody:
    'Send a <b>voice message</b>, <b>audio file</b>, or short recording (10–15 seconds works best).\n\n' +
    'I will identify the track and search for a legally downloadable MP3.',
  audioTooLarge: '⚠️ Audio file is too large for recognition (maximum 25 MB). Please send a shorter clip.',
  analyzingAudio: '🎙️ Listening and analyzing your audio clip...',
  recognitionNotConfigured:
    '⚙️ <b>Audio Recognition Not Configured</b>\n\n' +
    'Voice song recognition requires an API key (AudD, ACRCloud, or AcoustID) configured by the bot administrator.\n\n' +
    'You can still search for any song manually by typing its name!',
  recognitionFailed:
    '😕 <b>Could Not Identify This Audio</b>\n\n' +
    'Try sending a clearer 10–15 second recording with less background noise, or search manually by song title or artist.',
  recognitionSuccessHeader:
    '✅ <b>Song Identified!</b>\n\n' +
    '🎵 <b>Title:</b> {title}\n' +
    '👤 <b>Artist:</b> {artist}\n' +
    '{albumLine}' +
    '🔎 Searching authorized free catalogs for a downloadable MP3...',
  recognitionNoFreeDownload:
    'ℹ️ Identified as <b>{title} — {artist}</b>.\n\n' +
    'No authorized free/Creative Commons MP3 download was found in the configured free catalogs for this copyrighted/commercial recording.',
  recognitionError:
    '❌ Sorry, something went wrong while processing your audio clip. Please try searching manually.',

  helpText:
    '❓ <b>How to Use Music Downloader Bot</b>\n\n' +
    '<b>1. Search Music</b>\n' +
    '• Tap <b>Search Music</b> or send any song title, artist name, or <code>Title - Artist</code>.\n' +
    '• Supports both <b>English</b> and <b>Persian (فارسی)</b> queries.\n' +
    '• Fuzzy matching helps with typos (e.g. <code>Blinding Light</code>).\n\n' +
    '<b>2. Identify Music (Voice / Audio)</b>\n' +
    '• Send a Telegram voice note, audio file, or short recording from another device.\n' +
    '• The bot identifies the song (when recognition APIs are configured) and searches free, authorized catalogs for a downloadable MP3.\n\n' +
    '<b>3. Commands</b>\n' +
    '• /start — Open main menu\n' +
    '• /search &lt;query&gt; — Quick music search\n' +
    '• /lang — Change language\n' +
    '• /help — Show this help guide\n' +
    '• /admin — Admin control panel (authorized admins only)',

  aboutText:
    'ℹ️ <b>About Music Downloader Bot</b>\n\n' +
    '• Built with Node.js, Telegraf.js, SQLite, and FFmpeg.\n' +
    '• Integrates legitimate free &amp; open music catalogs (Jamendo Creative Commons, Internet Archive Audio, and MusicBrainz metadata).\n' +
    '• Only delivers full MP3 downloads when the source and license explicitly permit downloading.\n' +
    '• Embeds ID3 metadata and cover art automatically.',

  unknownCommand: '❓ Unknown command. Send /help to see available commands or type a song name to search.',
  unexpectedError: '❌ Something went wrong. Please try again shortly.',
  unexpectedErrorCb: 'An unexpected error occurred. Please try again.',
  blockedCb: 'Your access to this bot has been restricted.',
  blockedMsg: 'Your account has been restricted from using this bot. Please contact an administrator if you believe this is a mistake.',
  maintenanceMsg: '🛠 The bot is currently undergoing scheduled maintenance. Please check back shortly!',
  rateLimitCb: 'Too many requests. Please wait {sec}s.',
  rateLimitMsg: '⏳ You are sending requests too quickly. Please wait {sec} seconds and try again.',
  forceSubTitle:
    '🔒 <b>Channel Membership Required</b>\n\n' +
    'To use this bot, please join the required channel(s) below and then tap <b>Verify Membership</b>.',
  forceSubCb: 'Please join the required channel(s) first.',
  forceSubJoinBtn: '📢 Join {title}',
  forceSubVerifyBtn: '✅ Verify Membership',
  forceSubVerifiedCb: '✅ Membership verified!',
  forceSubNotJoinedCb: '❌ You have not joined all required channels yet.'
};
