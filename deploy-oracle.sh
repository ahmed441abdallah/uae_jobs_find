#!/usr/bin/env bash
# UAE Jobs Bot — one-shot deploy on a fresh Ubuntu server (Oracle Cloud Free / any VPS)
# Run from inside the unzipped project folder:  bash deploy-oracle.sh
set -euo pipefail
cd "$(dirname "$0")"

[ -f docker-compose.yml ] || { echo "ERROR: run this inside the uae-jobs-telegram-bot folder"; exit 1; }

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi
# Use sudo for docker in this session (group change needs re-login)
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo docker"

if [ ! -f .env ]; then
  echo "==> Creating .env (token is typed hidden, never shown)"
  read -rsp "Paste your NEW Telegram bot token, then Enter: " TOKEN; echo
  [ -n "$TOKEN" ] || { echo "ERROR: empty token"; exit 1; }
  DBPASS="$(openssl rand -hex 24)"; ADMINKEY="$(openssl rand -hex 24)"
  umask 077
  cat > .env <<EOF
NODE_ENV=production
PORT=3000
LOG_LEVEL=log
TELEGRAM_BOT_TOKEN=$TOKEN
TELEGRAM_MODE=polling
BOT_LAUNCH_UPDATES=true
POSTGRES_DB=uae_jobs
POSTGRES_USER=uae_jobs
POSTGRES_PASSWORD=$DBPASS
DATABASE_URL=postgresql://uae_jobs:$DBPASS@postgres:5432/uae_jobs?schema=public
REDIS_HOST=redis
REDIS_PORT=6379
ADMIN_API_KEY=$ADMINKEY
LINKEDIN_API_BASE_URL=
LINKEDIN_API_KEY=
INDEED_API_BASE_URL=
INDEED_API_KEY=
NAUKRIGULF_API_BASE_URL=
NAUKRIGULF_API_KEY=
FETCH_ON_STARTUP=true
JOBS_PAGE_SIZE=5
EOF
  chmod 600 .env
  echo "==> .env written (chmod 600). Keep it private."
else
  echo "==> .env already exists, keeping it."
fi

echo "==> Building and starting (first build takes a few minutes)..."
$DOCKER compose up --build -d
sleep 5
$DOCKER compose ps
echo
echo "==> Last log lines:"
$DOCKER compose logs --tail=30 app worker || true
echo
echo "Done. Send /start to your bot on Telegram."
echo "Useful:  docker compose logs -f app worker   |   docker compose restart   |   docker compose down"
echo "NOTE: provider API keys are still empty, so the bot will reply but no real jobs flow until a provider is wired."
