# 🎵 Telegram Music Downloader Bot

A complete, production-ready **Telegram Music Downloader Bot** built with **Node.js (JavaScript)**, **Telegraf.js**, **SQLite**, **FFmpeg/FFprobe**, and **PM2**.

Designed for smooth deployment on an **Ubuntu VPS**, it provides a modern **bilingual UI (English & Persian / فارسی)**, intelligent fuzzy music search, voice/audio song recognition adapters, MP3 delivery with ID3 metadata & cover thumbnails, an optional force-subscription gate (**disabled by default**), and a full **Telegram Admin Panel**.

---

## ✨ Key Features

- **🌐 Bilingual Experience (Persian & English):**
  - On first `/start`, users choose between **🇮🇷 فارسی (Persian)** and **🇬🇧 English**.
  - All menus, inline buttons, search cards, download progress, error messages, and help pages dynamically adapt to the chosen language (switchable anytime via `/lang` or the menu button).
- **🔎 Intelligent Fuzzy Music Search:**
  - Supports song titles, artist names, `Title - Artist` queries, misspelled/partial titles (e.g., `"Blinding Light"` → `"Blinding Lights - The Weeknd"`), and **English + Persian** queries (normalizing Persian/Arabic `ی`/`ک`, ZWNJ, digits, and diacritics).
  - Powered by `Fuse.js`, Levenshtein similarity, token overlap scoring, and MusicBrainz fuzzy hint resolution.
- **🎼 Legal & Modular Free Music Providers:**
  - **Internet Archive (`archive.org`):** Keyless access to open-licensed & public-domain audio (`mediatype:audio`), filtering out samples/previews and extracting direct MP3 links.
  - **Jamendo API v3:** Free for non-commercial use with `JAMENDO_CLIENT_ID`. Strictly checks `audiodownload_allowed === true` before enabling downloads.
  - **MusicBrainz:** Keyless metadata catalog (respecting `1 req/sec` rate limit) with Cover Art Archive artwork and spelling correction. Clearly marked metadata-only (no fake downloads).
  - *Note:* Never scrapes YouTube, Spotify, or SoundCloud, and never passes previews off as full MP3 downloads.
- **🎙️ Voice & Audio Recognition:**
  - Send a Telegram voice note, audio file, or short recording from another device.
  - Trims/converts via FFmpeg into an optimal clip and queries configured adapters (**AudD**, **ACRCloud**, or **AcoustID/Chromaprint**), then searches authorized free catalogs for a downloadable MP3.
- **🎧 High-Quality MP3 Delivery:**
  - Streams with size caps & retries, embeds **ID3v2.3 metadata** (`title`, `artist`, `album`, `license`) and resized JPEG cover thumbnails (`<= 320x320`) via FFmpeg, delivers via Telegram `sendAudio`, and deletes all temporary files automatically.
- **🛡 Full Telegram Admin Panel (`/admin`):**
  1. **Bot Statistics** (total/active/blocked users, daily/monthly searches, downloads, recognitions, top tracks)
  2. **User Management** (browse, search by Telegram ID, inspect stats, block/unblock)
  3. **Channel Membership Settings** (**disabled by default**; add/remove channels, toggle gate, verify bot admin permissions via `getChatMember`)
  4. **Music & Recognition API Management** (enable/disable, priority ordering, AES-256-GCM encrypted key setup inside Telegram with auto-deletion of secret messages, live health checks)
  5. **Bot Settings** (max file size, rate limits, MP3 bitrate, results per page)
  6. **Broadcast Messages** (preview & throttled delivery to active users)
  7. **Download Statistics** (per-provider breakdown & recent logs)
  8. **Error Logs** (view & clear SQLite error logs)
  9. **Maintenance Mode** (restrict regular users while admins keep access)

---

## ⚡ One-Line Ubuntu VPS Installer & Uninstaller

### Install (One-Line)
Run this single command on a fresh **Ubuntu 20.04 / 22.04 / 24.04 VPS**.  
It automatically installs all prerequisites (**Node.js 20 LTS, FFmpeg, FFprobe, Chromaprint, SQLite, build tools, PM2**), clones the repository, **interactively asks for your `BOT_TOKEN` and Admin `Chat ID`**, initializes SQLite, and starts the bot:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Zenvoraa/music-bot/main/scripts/install.sh)
```

### Complete Uninstall (One-Line)
To remove the bot, `.env`, SQLite database, logs, backups, and dependencies installed specifically by this project. The uninstaller tracks package ownership: it preserves Node.js, PM2, and system packages that were already present or are still used by other PM2 apps:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Zenvoraa/music-bot/main/scripts/uninstall.sh)
```

The uninstaller removes this bot's PM2 process and project data. It removes the global PM2 package only if this installer originally installed PM2 and no other PM2 apps remain. It removes Node.js and apt prerequisites only when they were not installed before this project. Existing/shared server software is preserved.

If you want to specify a custom target folder or repo URL during install:
```bash
REPO_URL="https://github.com/Zenvoraa/music-bot.git" INSTALL_DIR="$HOME/music-bot" bash <(curl -fsSL https://raw.githubusercontent.com/Zenvoraa/music-bot/main/scripts/install.sh)
```

---

## 🔌 API Capabilities & Limitations

| Service | Type | Key Required? | Free Tier / Notes |
| :--- | :--- | :--- | :--- |
| **Internet Archive** | Music & MP3s | No | Free, keyless public/open audio downloads. |
| **Jamendo v3** | Music & MP3s | Yes (`JAMENDO_CLIENT_ID`) | Free for non-commercial apps (~35k req/month). Respects `audiodownload_allowed`. |
| **MusicBrainz** | Metadata Only | No | `1 req/sec` rate limit enforced. Used for fuzzy spelling hints & cover art; no audio files hosted. |
| **Free Music Archive** | Discontinued | N/A | Official FMA REST API was discontinued; not used as a live source. |
| **AudD** | Recognition | Yes (`AUDD_API_TOKEN`) | 14-day / 300-request free trial (no credit card); paid afterward. |
| **ACRCloud** | Recognition | Yes (`ACRCLOUD_*`) | 14-day free trial (no credit card); usage-based afterward. |
| **AcoustID** | Recognition | Yes (`ACOUSTID_API_KEY`) | Free API key + `fpcalc` (`libchromaprint-tools`); best for clean/direct audio files. |

All optional API keys can be omitted at startup — unconfigured providers disable gracefully without crashing the bot.

---

## 🔑 Getting Your Credentials

1. **Telegram Bot Token (`BOT_TOKEN`):** Message [@BotFather](https://t.me/BotFather) → `/newbot` → copy the token.
2. **Admin Telegram ID (`ADMIN_IDS`):** Message [@userinfobot](https://t.me/userinfobot) → copy your numeric `Id`.
3. **Jamendo Client ID (Optional, Free Non-Commercial):** Register at [developer.jamendo.com](https://developer.jamendo.com).
4. **AudD / ACRCloud / AcoustID (Optional, Voice Recognition):** Register at [audd.io](https://audd.io), [acrcloud.com](https://www.acrcloud.com), or [acoustid.org](https://acoustid.org).

---

## 🛠 Manual Installation (Ubuntu VPS or Local)

1. **Install system packages:**
   ```bash
   sudo apt-get update
   sudo apt-get install -y curl git ffmpeg libchromaprint-tools build-essential python3
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt-get install -y nodejs
   ```

2. **Clone & install dependencies:**
   ```bash
   git clone https://github.com/Zenvoraa/music-bot.git music-bot
   cd music-bot
   npm ci --omit=dev
   ```

3. **Configure environment:**
   ```bash
   cp .env.example .env
   nano .env
   ```
   Set `BOT_TOKEN` and `ADMIN_IDS` (no quotes needed).

4. **Initialize SQLite database & run health check:**
   ```bash
   npm run db:init
   npm run health
   ```

5. **Run in production with PM2:**
   ```bash
   sudo npm install -g pm2
   pm2 start ecosystem.config.js
   pm2 save
   pm2 startup
   ```

### Useful PM2 & Update Commands
```bash
pm2 status
pm2 logs music-downloader-bot
pm2 restart music-downloader-bot

# Update safely without losing SQLite user data:
git pull
npm ci --omit=dev
npm run db:init
pm2 reload ecosystem.config.js --update-env
```

---

## 🧪 Testing

Run the automated test suite (`node --test`):

```bash
npm test
```

The test suite verifies:
- Bilingual (`en` & `fa`) UI switching, persistence, and Persian/English text normalization.
- Fuzzy search ranking (`"Blinding Light"` → `"Blinding Lights - The Weeknd"`).
- Non-destructive SQLite schema migrations & AES-256-GCM credential encryption.
- Provider download authorization rules (Jamendo `audiodownload_allowed`, Internet Archive MP3 filtering, MusicBrainz metadata-only enforcement).
- Voice recognition adapters (ACRCloud HMAC-SHA1 signing, AudD parsing, temp cleanup).
- FFmpeg delivery pipeline, rate limiting, admin authorization, maintenance mode, and force-subscription middleware.

---

## 📂 Project Structure

```text
music-bot/
├── index.js                     # Application entry point & graceful shutdown
├── ecosystem.config.js          # PM2 configuration
├── package.json
├── .env.example
├── scripts/
│   ├── install.sh               # Interactive one-line Ubuntu VPS installer
│   ├── deploy-ubuntu.sh         # Quick VPS re-deploy helper
│   ├── init-db.js               # Safe SQLite migration & seed script
│   └── health-check.js          # Verifies FFmpeg, SQLite, and provider status
├── src/
│   ├── app.js                   # Service wiring & lifecycle
│   ├── config/                  # Env loader & constants
│   ├── i18n/                    # English & Persian UI dictionaries
│   ├── utils/                   # Logger, AES-256-GCM crypto, fuzzy & Persian/English text tools
│   ├── database/                # SQLite driver, versioned migrations, repositories
│   ├── services/
│   │   ├── audio/               # FFmpeg / FFprobe wrapper
│   │   ├── music/               # ProviderManager, SearchService, DownloadService
│   │   └── recognition/         # AudD, ACRCloud, AcoustID adapters
│   ├── bot/                     # Telegraf instance, commands, handlers, keyboards, middlewares
│   └── admin/                   # AdminService & /admin Telegram panel
└── tests/                       # Automated Node.js test suite
```
