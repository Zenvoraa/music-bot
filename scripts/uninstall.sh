#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Telegram Music Downloader Bot - Safe Complete One-Line Ubuntu Uninstaller
# ==============================================================================
# Usage:
#   bash <(curl -fsSL https://raw.githubusercontent.com/Zenvoraa/music-bot/main/scripts/uninstall.sh)
#   --yes / -y skips confirmation. FORCE=1 does the same.
#   INSTALL_DIR=/path overrides the default project directory.
# ==============================================================================

MANIFEST_FILE="$HOME/.music-bot-install.manifest"
FORCE="${FORCE:-0}"
for arg in "$@"; do
  [[ "$arg" == "--yes" || "$arg" == "-y" ]] && FORCE=1
done

# Read only plain key=value data; do not source/execute a manifest as shell code.
MANIFEST_INSTALL_DIR=""
NODE_PREINSTALLED=1
PM2_PREINSTALLED=1
NODEJS_PACKAGE_PREINSTALLED=1
NODE_REPO_ADDED=0
NEWLY_INSTALLED_PKGS=""
if [ -f "$MANIFEST_FILE" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      INSTALL_DIR=*) MANIFEST_INSTALL_DIR="${line#INSTALL_DIR=}" ;;
      NODE_PREINSTALLED=*) NODE_PREINSTALLED="${line#NODE_PREINSTALLED=}" ;;
      PM2_PREINSTALLED=*) PM2_PREINSTALLED="${line#PM2_PREINSTALLED=}" ;;
      NODEJS_PACKAGE_PREINSTALLED=*) NODEJS_PACKAGE_PREINSTALLED="${line#NODEJS_PACKAGE_PREINSTALLED=}" ;;
      NODE_REPO_ADDED=*) NODE_REPO_ADDED="${line#NODE_REPO_ADDED=}" ;;
      NEWLY_INSTALLED_PKGS=*) NEWLY_INSTALLED_PKGS="${line#NEWLY_INSTALLED_PKGS=}" ;;
    esac
  done < "$MANIFEST_FILE"
fi

APP_DIR="${INSTALL_DIR:-${MANIFEST_INSTALL_DIR:-$HOME/music-bot}}"
if [ -f "./package.json" ] && [ -f "./ecosystem.config.js" ] && [ -f "./index.js" ]; then
  APP_DIR="$(pwd)"
fi

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'
info() { echo -e "${CYAN}[INFO]${NC} $*"; }
ok() { echo -e "${GREEN}[OK]${NC} $*"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }

prompt_read() {
  local prompt_text="$1" var_name="$2" value=""
  if [ -r /dev/tty ]; then read -r -p "$prompt_text" value </dev/tty
  else read -r -p "$prompt_text" value
  fi
  printf -v "$var_name" '%s' "$value"
}
run_sudo() {
  if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi
}

echo ""
echo -e "${RED}============================================================${NC}"
echo -e "${RED}   Telegram Music Downloader Bot - Safe Complete Uninstaller${NC}"
echo -e "${RED}============================================================${NC}"
echo ""
echo "This will remove:"
echo "  • This bot's PM2 process, project directory, .env, SQLite data, logs and backups"
echo "  • Only OS packages recorded as newly installed by this installer"
echo "  • Node.js / PM2 only when this installer originally installed them"
echo "  • NodeSource repository only when this installer added it"
echo ""
echo "Project directory: $APP_DIR"
echo ""

if [ "$FORCE" != "1" ]; then
  prompt_read "Continue with complete uninstall? (y/N): " CONFIRM
  if [[ ! "${CONFIRM,,}" =~ ^(y|yes)$ ]]; then
    echo "Uninstall cancelled."
    exit 0
  fi
fi

# 1. Remove only this bot's PM2 process.
if command -v pm2 >/dev/null 2>&1; then
  info "Stopping and deleting PM2 process 'music-downloader-bot'..."
  pm2 stop music-downloader-bot >/dev/null 2>&1 || true
  pm2 delete music-downloader-bot >/dev/null 2>&1 || true
  pm2 save --force >/dev/null 2>&1 || true

  # Determine whether other applications still depend on this PM2 installation.
  OTHER_PM2_APPS=1
  if command -v node >/dev/null 2>&1; then
    if pm2 jlist 2>/dev/null | node -e '
      let s=""; process.stdin.on("data",d=>s+=d).on("end",()=>{
        try { const a=JSON.parse(s); process.exit(a.some(x=>x.name!=="music-downloader-bot")?0:1); }
        catch (_) { process.exit(0); }
      });' ; then
      OTHER_PM2_APPS=1
    else
      OTHER_PM2_APPS=0
    fi
  fi

  if [ "$OTHER_PM2_APPS" -eq 0 ] && [ "$PM2_PREINSTALLED" = "0" ]; then
    info "No other PM2 apps remain and PM2 was installed by this project; removing its startup and global package..."
    pm2 unstartup >/dev/null 2>&1 || true
    pm2 kill >/dev/null 2>&1 || true
    if command -v npm >/dev/null 2>&1; then
      run_sudo npm uninstall -g pm2 || true
    fi
    rm -rf "$HOME/.pm2"
    ok "Project-installed PM2 removed."
  elif [ "$OTHER_PM2_APPS" -eq 1 ]; then
    warn "Other PM2 apps exist (or the process list could not be verified); keeping PM2 and its startup service."
  else
    info "PM2 existed before this project; keeping the shared PM2 installation."
  fi
else
  info "PM2 is not installed or not available in this user's PATH."
fi

# 2. Remove only the project directory identified by the installer/current project.
if [ -d "$APP_DIR" ]; then
  info "Removing project directory and its local data: $APP_DIR"
  case "$(realpath "$APP_DIR")" in
    "/"|"$HOME"|"/usr"|"/opt"|"/var"|"/etc")
      echo "[ERROR] Refusing to remove unsafe directory: $APP_DIR" >&2
      exit 1
      ;;
  esac
  if [ "$(pwd)" = "$APP_DIR" ]; then cd "$HOME"; fi
  rm -rf -- "$APP_DIR"
  ok "Removed project directory."
else
  warn "Project directory not found; it may already have been removed."
fi

rm -f "$MANIFEST_FILE"
rm -rf "$HOME"/music-bot-backup* /tmp/music-bot* 2>/dev/null || true

# 3. Purge only packages that were absent before the installer ran.
PURGE_PKGS=()
for pkg in $NEWLY_INSTALLED_PKGS; do
  case "$pkg" in
    ca-certificates|gnupg|curl|git|ffmpeg|libchromaprint-tools|sqlite3|libsqlite3-dev|build-essential|python3)
      PURGE_PKGS+=("$pkg")
      ;;
  esac
done

if [ "$NODEJS_PACKAGE_PREINSTALLED" = "0" ] && dpkg -s nodejs >/dev/null 2>&1; then
  PURGE_PKGS+=(nodejs)
fi

if [ "${#PURGE_PKGS[@]}" -gt 0 ]; then
  info "Purging packages installed by this project: ${PURGE_PKGS[*]}"
  run_sudo apt-get purge -y "${PURGE_PKGS[@]}"
else
  info "No project-owned apt packages need purging; pre-existing packages will be preserved."
fi

# Remove NodeSource files only if this installer created the repository.
if [ "$NODE_REPO_ADDED" = "1" ]; then
  info "Removing the NodeSource repository added by this installer..."
  run_sudo rm -f /etc/apt/sources.list.d/nodesource.list /etc/apt/sources.list.d/nodesource.sources /etc/apt/keyrings/nodesource.gpg
fi

# Remove PM2 only when the installer installed it and no other PM2 apps remain.
# (Handled above; do not globally uninstall a pre-existing/shared PM2.)

info "Removing now-unused apt dependencies and cleaning apt cache..."
run_sudo apt-get autoremove -y --purge || true
run_sudo apt-get clean || true

if [ "$NODE_PREINSTALLED" = "0" ] && [ "$NODEJS_PACKAGE_PREINSTALLED" = "0" ]; then
  rm -rf "$HOME/.npm" "$HOME/.node-gyp" 2>/dev/null || true
fi

echo ""
ok "Uninstall finished. The bot, its data, and recorded project-installed dependencies have been removed."
echo "Pre-existing/shared Node.js, PM2, and apt packages were preserved."
echo ""
