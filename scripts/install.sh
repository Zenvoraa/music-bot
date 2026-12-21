#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Telegram Music Downloader Bot - Interactive One-Line Ubuntu VPS Installer
# ==============================================================================
# Usage:
#   bash <(curl -fsSL https://raw.githubusercontent.com/Zenvoraa/music-bot/main/scripts/install.sh)
#
# Optional environment overrides:
#   REPO_URL="https://github.com/Zenvoraa/music-bot.git"
#   INSTALL_DIR="$HOME/music-bot"
# ==============================================================================

DEFAULT_REPO_URL="${REPO_URL:-https://github.com/Zenvoraa/music-bot.git}"
DEFAULT_INSTALL_DIR="${INSTALL_DIR:-$HOME/music-bot}"
MANIFEST_FILE="$HOME/.music-bot-install.manifest"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
err()   { echo -e "${RED}[ERROR]${NC} $*"; }

prompt_read() {
  local prompt_text="$1"
  local var_name="$2"
  local is_secret="${3:-0}"
  local value=""

  if [ -r /dev/tty ]; then
    if [ "$is_secret" = "1" ]; then
      read -r -s -p "$prompt_text" value </dev/tty
      echo "" >/dev/tty
    else
      read -r -p "$prompt_text" value </dev/tty
    fi
  else
    if [ "$is_secret" = "1" ]; then
      read -r -s -p "$prompt_text" value
      echo ""
    else
      read -r -p "$prompt_text" value
    fi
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

is_pkg_installed() {
  dpkg -s "$1" >/dev/null 2>&1
}

echo ""
echo -e "${GREEN}============================================================${NC}"
echo -e "${GREEN}   Telegram Music Downloader Bot - Ubuntu VPS Installer     ${NC}"
echo -e "${GREEN}============================================================${NC}"
echo ""

# Track which packages were installed specifically by this script
APT_PACKAGES=(ca-certificates gnupg curl git ffmpeg libchromaprint-tools sqlite3 libsqlite3-dev build-essential python3)
NEWLY_INSTALLED_PKGS=()
for pkg in "${APT_PACKAGES[@]}"; do
  if ! is_pkg_installed "$pkg"; then
    NEWLY_INSTALLED_PKGS+=("$pkg")
  fi
done

NODE_PREINSTALLED=1
if ! command -v node >/dev/null 2>&1; then
  NODE_PREINSTALLED=0
fi

# Track the Debian Node.js package separately (Node may also come from nvm).
NODEJS_PACKAGE_PREINSTALLED=1
if ! is_pkg_installed nodejs; then
  NODEJS_PACKAGE_PREINSTALLED=0
fi

# Never remove a NodeSource repository that existed before this installer.
NODE_REPO_ADDED=0
if [ ! -f /etc/apt/sources.list.d/nodesource.list ] && [ ! -f /etc/apt/sources.list.d/nodesource.sources ]; then
  NODE_REPO_WAS_ABSENT=1
else
  NODE_REPO_WAS_ABSENT=0
fi

PM2_PREINSTALLED=1
if ! command -v pm2 >/dev/null 2>&1; then
  PM2_PREINSTALLED=0
fi

# Preserve ownership information from earlier runs of this installer.
# Re-running the installer must not make previously project-installed tools
# look like pre-existing system software.
if [ -f "$MANIFEST_FILE" ]; then
  while IFS= read -r manifest_line || [ -n "$manifest_line" ]; do
    case "$manifest_line" in
      NODE_PREINSTALLED=0) NODE_PREINSTALLED=0 ;;
      PM2_PREINSTALLED=0) PM2_PREINSTALLED=0 ;;
      NODEJS_PACKAGE_PREINSTALLED=0) NODEJS_PACKAGE_PREINSTALLED=0 ;;
      NODE_REPO_ADDED=1) NODE_REPO_ADDED=1 ;;
      NEWLY_INSTALLED_PKGS=*)
        prior_pkgs="${manifest_line#NEWLY_INSTALLED_PKGS=}"
        for prior_pkg in $prior_pkgs; do
          found=0
          for current_pkg in "${NEWLY_INSTALLED_PKGS[@]}"; do
            [ "$current_pkg" = "$prior_pkg" ] && found=1 && break
          done
          [ "$found" -eq 1 ] || NEWLY_INSTALLED_PKGS+=("$prior_pkg")
        done
        ;;
    esac
  done < "$MANIFEST_FILE"
fi

# Write a recovery manifest before changing the host. This lets the uninstaller
# identify project-owned packages even if a later install step fails.
write_install_manifest() {
  local manifest_dir="${1:-$DEFAULT_INSTALL_DIR}"
  cat > "$MANIFEST_FILE" <<EOF
INSTALL_DIR=$manifest_dir
NODE_PREINSTALLED=$NODE_PREINSTALLED
PM2_PREINSTALLED=$PM2_PREINSTALLED
NODEJS_PACKAGE_PREINSTALLED=$NODEJS_PACKAGE_PREINSTALLED
NODE_REPO_ADDED=$NODE_REPO_ADDED
NEWLY_INSTALLED_PKGS=${NEWLY_INSTALLED_PKGS[*]:-}
INSTALLED_AT=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
EOF
  chmod 600 "$MANIFEST_FILE"
}

INITIAL_APP_DIR="$DEFAULT_INSTALL_DIR"
if [ -f "./package.json" ] && [ -f "./ecosystem.config.js" ] && [ -f "./index.js" ]; then
  INITIAL_APP_DIR="$(pwd)"
fi
write_install_manifest "$INITIAL_APP_DIR"

# 1. Install all OS & project prerequisites
info "Updating apt and installing all prerequisites (FFmpeg, FFprobe, Chromaprint, SQLite, build tools)..."
run_sudo apt-get update -y
run_sudo apt-get install -y "${APT_PACKAGES[@]}"

# 2. Install Node.js 20 LTS if missing or < 20
NEED_NODE=0
if ! command -v node >/dev/null 2>&1; then
  NEED_NODE=1
else
  NODE_MAJOR=$(node -v | sed 's/v\([0-9]*\).*/\1/')
  if [ "$NODE_MAJOR" -lt 20 ]; then
    NEED_NODE=1
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  info "Installing Node.js 20 LTS..."
  if [ "$(id -u)" -eq 0 ]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  else
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  fi
  run_sudo apt-get install -y nodejs
  if [ "$NODEJS_PACKAGE_PREINSTALLED" -eq 0 ] && [ "$NODE_REPO_WAS_ABSENT" -eq 1 ] && { [ -f /etc/apt/sources.list.d/nodesource.list ] || [ -f /etc/apt/sources.list.d/nodesource.sources ]; }; then
    NODE_REPO_ADDED=1
  fi
fi

ok "Node.js: $(node -v) | npm: $(npm -v)"
ok "FFmpeg: $(ffmpeg -version | head -n 1)"
ok "SQLite: $(sqlite3 --version)"

# Persist Node.js and repository ownership before cloning or npm operations.
write_install_manifest "$INITIAL_APP_DIR"

# 3. Locate or clone repository
if [ -f "./package.json" ] && [ -f "./ecosystem.config.js" ] && [ -f "./index.js" ]; then
  APP_DIR="$(pwd)"
  info "Detected existing repository in $APP_DIR"
else
  APP_DIR="$DEFAULT_INSTALL_DIR"
  if [ -d "$APP_DIR/.git" ]; then
    info "Repository already exists in $APP_DIR. Pulling latest changes..."
    git -C "$APP_DIR" pull --ff-only
  else
    if [[ "$DEFAULT_REPO_URL" == *"Zenvoraa/music-bot"* ]]; then
      prompt_read "Enter your GitHub repository URL (https://github.com/...git): " REPO_INPUT
      if [ -z "$REPO_INPUT" ]; then
        err "GitHub repository URL is required."
        exit 1
      fi
      DEFAULT_REPO_URL="$REPO_INPUT"
    fi
    info "Cloning $DEFAULT_REPO_URL into $APP_DIR..."
    git clone "$DEFAULT_REPO_URL" "$APP_DIR"
  fi
  cd "$APP_DIR"
fi

# Refresh manifest with the final project path before installing app dependencies.
write_install_manifest "$APP_DIR"

# 4. Install Node dependencies
info "Installing Node.js dependencies..."
npm ci --omit=dev || npm install --omit=dev
ok "Dependencies installed."

# 5. Interactive .env setup
CONFIGURE_ENV="y"
if [ -f ".env" ]; then
  warn "An existing .env file was found."
  prompt_read "Do you want to reconfigure .env? (y/N): " RECONF
  if [[ ! "${RECONF,,}" =~ ^(y|yes)$ ]]; then
    CONFIGURE_ENV="n"
  fi
fi

if [ "$CONFIGURE_ENV" = "y" ]; then
  echo ""
  info "Let's configure your Telegram bot credentials:"
  echo "  • Get BOT_TOKEN from @BotFather on Telegram"
  echo "  • Get your numeric Chat/User ID from @userinfobot"
  echo ""

  BOT_TOKEN=""
  while true; do
    prompt_read "Enter BOT_TOKEN: " BOT_TOKEN 1
    BOT_TOKEN="$(echo "$BOT_TOKEN" | xargs)"
    if [[ "$BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{20,}$ ]]; then
      break
    fi
    err "Invalid BOT_TOKEN format. Example: 123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
  done

  ADMIN_IDS=""
  while true; do
    prompt_read "Enter Admin Telegram ID (or comma-separated IDs): " ADMIN_IDS
    ADMIN_IDS="$(echo "$ADMIN_IDS" | tr -d ' ')"
    if [[ "$ADMIN_IDS" =~ ^[0-9]+(,[0-9]+)*$ ]]; then
      break
    fi
    err "Invalid ID. Please enter numeric Telegram ID(s), e.g. 123456789"
  done

  prompt_read "Optional - Jamendo Client ID (press Enter to skip): " JAMENDO_CLIENT_ID
  prompt_read "Optional - AudD API Token (press Enter to skip): " AUDD_API_TOKEN

  cp .env.example .env

  python3 - <<PYEOF
from pathlib import Path

env_path = Path(".env")
content = env_path.read_text(encoding="utf-8")

replacements = {
    "BOT_TOKEN=": f"BOT_TOKEN={'''$BOT_TOKEN'''}",
    "ADMIN_IDS=": f"ADMIN_IDS={'''$ADMIN_IDS'''}",
    "JAMENDO_CLIENT_ID=": f"JAMENDO_CLIENT_ID={'''${JAMENDO_CLIENT_ID:-}'''}",
    "AUDD_API_TOKEN=": f"AUDD_API_TOKEN={'''${AUDD_API_TOKEN:-}'''}",
}

lines = []
for line in content.splitlines():
    replaced = False
    for prefix, new_line in replacements.items():
        if line.startswith(prefix):
            lines.append(new_line)
            replaced = True
            break
    if not replaced:
        lines.append(line)

env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
PYEOF

  chmod 600 .env
  ok ".env configured securely (chmod 600)."
fi

# 6. Initialize SQLite Database
info "Initializing SQLite database..."
npm run db:init
ok "Database initialized."

# 7. Install & start PM2
if ! command -v pm2 >/dev/null 2>&1; then
  info "Installing PM2 globally..."
  run_sudo npm install -g pm2
fi

info "Starting bot with PM2..."
pm2 startOrReload ecosystem.config.js --update-env
pm2 save

# 8. Save the final manifest after successful installation.
write_install_manifest "$APP_DIR"

echo ""
ok "Installation complete! Your Telegram Music Downloader Bot is running."
echo ""
echo -e "${CYAN}Useful PM2 Commands:${NC}"
echo "  pm2 status                       # Check bot status"
echo "  pm2 logs music-downloader-bot    # View live logs"
echo "  pm2 restart music-downloader-bot # Restart bot"
echo "  pm2 startup                      # Enable auto-start on server reboot"
echo ""
