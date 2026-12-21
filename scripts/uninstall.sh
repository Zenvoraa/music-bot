#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Telegram Music Downloader Bot - Complete One-Line Ubuntu Uninstaller
# ==============================================================================
# Usage:
#   bash <(curl -fsSL https://raw.githubusercontent.com/YOUR_USERNAME/YOUR_REPO/main/scripts/uninstall.sh)
#
# Optional flags / env:
#   --yes | FORCE=1      Skip confirmation prompt
#   INSTALL_DIR=...      Custom installation directory (default: $HOME/music-bot)
# ==============================================================================

MANIFEST_FILE="$HOME/.music-bot-install.manifest"
FORCE="${FORCE:-0}"
for arg in "$@"; do
  if [ "$arg" = "--yes" ] || [ "$arg" = "-y" ]; then
    FORCE=1
  fi
done

if [ -f "$MANIFEST_FILE" ]; then
  # shellcheck disable=SC1090
  source "$MANIFEST_FILE"
fi

APP_DIR="${INSTALL_DIR:-$HOME/music-bot}"
if [ -f "./package.json" ] && [ -f "./ecosystem.config.js" ] && [ -f "./index.js" ]; then
  APP_DIR="$(pwd)"
fi

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }

prompt_read() {
  local prompt_text="$1"
  local var_name="$2"
  local value=""
  if [ -r /dev/tty ]; then
    read -r -p "$prompt_text" value </dev/tty
  else
    read -r -p "$prompt_text" value
  fi
  printf -v "$var_name" '%s' "$value"
}

run_sudo() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  else
    sudo "$@"
  fi
}

echo ""
echo -e "${RED}============================================================${NC}"
echo -e "${RED}   Telegram Music Downloader Bot - Complete Uninstaller     ${NC}"
echo -e "${RED}============================================================${NC}"
echo ""
echo "This will completely remove:"
echo "  1. PM2 bot process (music-downloader-bot) & PM2 service/cache"
echo "  2. Project directory, .env secrets, SQLite database, logs, temp & backups:"
echo "     -> $APP_DIR"
echo "  3. Project prerequisites from this Ubuntu server:"
echo "     -> ffmpeg, libchromaprint-tools, sqlite3, libsqlite3-dev, nodejs, pm2"
echo ""

if [ "$FORCE" != "1" ]; then
  prompt_read "Are you sure you want to completely remove everything? (y/N): " CONFIRM
  if [[ ! "${CONFIRM,,}" =~ ^(y|yes)$ ]]; then
    echo "Uninstall cancelled."
    exit 0
  fi
fi

# 1. Stop and remove PM2 process & PM2 itself
if command -v pm2 >/dev/null 2>&1; then
  info "Stopping and deleting PM2 process 'music-downloader-bot'..."
  pm2 stop music-downloader-bot >/dev/null 2>&1 || true
  pm2 delete music-downloader-bot >/dev/null 2>&1 || true
  pm2 save --force >/dev/null 2>&1 || true

  # Check if any other PM2 apps exist
  REMAINING_APPS="$(pm2 jlist 2>/dev/null || echo '[]')"
  if [ "$REMAINING_APPS" = "[]" ] || [ -z "$REMAINING_APPS" ]; then
    info "No other PM2 processes detected. Removing PM2 startup, daemon, and package..."
    pm2 unstartup >/dev/null 2>&1 || true
    pm2 kill >/dev/null 2>&1 || true
    if command -v npm >/dev/null 2>&1; then
      run_sudo npm uninstall -g pm2 >/dev/null 2>&1 || true
    fi
    rm -rf "$HOME/.pm2"
  else
    warn "Other PM2 processes are still running; keeping global PM2 installed."
  fi
  ok "PM2 cleanup finished."
fi

# 2. Delete project files, SQLite database, logs, temp, and backups
if [ -d "$APP_DIR" ]; then
  info "Removing project directory, database, logs, and temp files at $APP_DIR..."
  # Move out of APP_DIR if currently inside it before deleting
  if [ "$(pwd)" = "$APP_DIR" ]; then
    cd "$HOME"
  fi
  rm -rf "$APP_DIR"
  ok "Removed $APP_DIR"
else
  warn "Project directory $APP_DIR was not found (already deleted)."
fi

# Remove any backup archives or manifest created by installer/user
rm -f "$MANIFEST_FILE"
rm -rf "$HOME"/music-bot-backup* /tmp/music-bot* 2>/dev/null || true

# 3. Purge project prerequisites (FFmpeg, Chromaprint, SQLite, Node.js, NodeSource repo)
info "Purging project prerequisites (ffmpeg, libchromaprint-tools, sqlite3, libsqlite3-dev, nodejs)..."
PURGE_PKGS=(ffmpeg libchromaprint-tools sqlite3 libsqlite3-dev nodejs)

# Also include build-essential/python3 ONLY if install.sh recorded that they were not preinstalled
if [ -n "${NEWLY_INSTALLED_PKGS:-}" ]; then
  for extra_pkg in $NEWLY_INSTALLED_PKGS; do
    if [ "$extra_pkg" = "build-essential" ] || [ "$extra_pkg" = "python3" ]; then
      PURGE_PKGS+=("$extra_pkg")
    fi
  done
fi

for pkg in "${PURGE_PKGS[@]}"; do
  if dpkg -s "$pkg" >/dev/null 2>&1; then
    run_sudo apt-get purge -y "$pkg" || true
  fi
done

# Remove NodeSource apt repository files if present
if [ -f /etc/apt/sources.list.d/nodesource.list ] || [ -f /etc/apt/sources.list.d/nodesource.sources ]; then
  info "Removing NodeSource apt repository configuration..."
  run_sudo rm -f /etc/apt/sources.list.d/nodesource.list /etc/apt/sources.list.d/nodesource.sources /etc/apt/keyrings/nodesource.gpg
fi

info "Running apt-get autoremove --purge and cleaning apt cache..."
run_sudo apt-get autoremove -y --purge || true
run_sudo apt-get clean || true

# Clean npm/node caches left behind
rm -rf "$HOME/.npm" "$HOME/.node-gyp" 2>/dev/null || true

echo ""
ok "Complete uninstall finished! All bot files, SQLite database, backups, PM2, and prerequisites have been removed."
echo ""
