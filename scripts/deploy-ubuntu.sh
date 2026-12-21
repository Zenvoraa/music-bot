#!/usr/bin/env bash
set -euo pipefail

echo "=== Telegram Music Downloader Bot - Ubuntu VPS Deployment ==="

# 1. System dependencies
sudo apt-get update
sudo apt-get install -y curl git ffmpeg libchromaprint-tools build-essential python3

# 2. Check Node.js (>= 20 LTS)
if ! command -v node >/dev/null 2>&1; then
  echo "Installing Node.js 20 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "Node version: $(node -v)"
echo "FFmpeg version: $(ffmpeg -version | head -n 1)"

# 3. Install npm packages
npm ci --omit=dev || npm install --omit=dev

# 4. Prepare environment file if missing
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. Please edit .env and set BOT_TOKEN and ADMIN_IDS before starting!"
fi

# 5. Initialize SQLite database (non-destructive migrations)
npm run db:init

# 6. Install PM2 if needed and start bot
if ! command -v pm2 >/dev/null 2>&1; then
  sudo npm install -g pm2
fi

pm2 startOrReload ecosystem.config.js --update-env
pm2 save

echo ""
echo "Deployment complete!"
echo "Useful commands:"
echo "  pm2 status"
echo "  pm2 logs music-downloader-bot"
echo "  pm2 restart music-downloader-bot"
