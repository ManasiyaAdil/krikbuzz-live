#!/usr/bin/env bash
# Krikbuzz Live — Idempotent Ubuntu 24.04 LTS Setup Script for Azure for Students VM
# Installs: Node.js 22 LTS, PostgreSQL 18 (matches Neon PG 18.x, localhost only), Redis 7 (localhost + password),
#           Caddy (auto HTTPS/WSS), UFW firewall (22/80/443 only), and krikbuzz-live systemd service.
#
# Usage:
#   sudo PUBLIC_HOSTNAME="krikbuzz-live.centralindia.cloudapp.azure.com" bash deploy/azure/setup-vm.sh
#
# NOTE: Does NOT touch Neon, does NOT print secrets, and does NOT purchase anything.

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Run with sudo: sudo PUBLIC_HOSTNAME=<host> bash setup-vm.sh" >&2
  exit 1
fi

PUBLIC_HOSTNAME="${PUBLIC_HOSTNAME:-}"
if [[ -z "${PUBLIC_HOSTNAME}" ]]; then
  echo "ERROR: Set PUBLIC_HOSTNAME (e.g. krikbuzz-live.centralindia.cloudapp.azure.com)" >&2
  exit 1
fi

REPO_URL="${REPO_URL:-https://github.com/ManasiyaAdil/krikbuzz-live.git}"
APP_DIR="/opt/krikbuzz-live"
ENV_DIR="/etc/krikbuzz-live"
ENV_FILE="${ENV_DIR}/backend.env"
LOCAL_DB_NAME="krikbuzz_live"
LOCAL_DB_USER="krikbuzz"
APP_USER="krikbuzz"
PG_MAJOR="18"

echo "=== [1/8] Creating 2 GB swap file if RAM < 3 GB (protects builds & DB) ==="
TOTAL_RAM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [[ "${TOTAL_RAM_MB}" -lt 3072 && ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=20 >/dev/null
  echo "Swap enabled (2 GB)."
else
  echo "RAM=${TOTAL_RAM_MB}MB — swap check complete."
fi

echo "=== [2/8] Installing system prerequisites, PostgreSQL ${PG_MAJOR} (PGDG repo, matches Neon), Redis 7, UFW ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw jq redis-server debian-keyring debian-archive-keyring apt-transport-https lsb-release
# Official PostgreSQL APT repository provides PostgreSQL 18 matching Neon's major version
install -d /usr/share/postgresql-common/pgdg
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" > /etc/apt/sources.list.d/pgdg.list
apt-get update -y
apt-get install -y "postgresql-${PG_MAJOR}" "postgresql-client-${PG_MAJOR}"

echo "=== [3/8] Installing Node.js 22 LTS ==="
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "Node version: $(node -v)"

echo "=== [4/8] Installing Caddy (auto Let's Encrypt HTTPS/WSS) ==="
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

echo "=== [5/8] Securing local PostgreSQL 16 and Redis 7 (127.0.0.1 only) ==="
systemctl enable --now postgresql
systemctl enable --now redis-server

# Generate local DB & Redis passwords ONCE if secrets file doesn't exist yet (never echoed!)
mkdir -p "${ENV_DIR}"
chmod 700 "${ENV_DIR}"
SECRETS_FILE="${ENV_DIR}/local-services.env"
if [[ ! -f "${SECRETS_FILE}" ]]; then
  umask 077
  LOCAL_DB_PASS="$(openssl rand -hex 24)"
  LOCAL_REDIS_PASS="$(openssl rand -hex 24)"
  cat > "${SECRETS_FILE}" <<EOF
LOCAL_DB_PASS=${LOCAL_DB_PASS}
LOCAL_REDIS_PASS=${LOCAL_REDIS_PASS}
EOF
  chmod 600 "${SECRETS_FILE}"
fi
# shellcheck disable=SC1090
source "${SECRETS_FILE}"

# Ensure local DB role & database exist
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${LOCAL_DB_USER}') THEN
    CREATE ROLE ${LOCAL_DB_USER} WITH LOGIN PASSWORD '${LOCAL_DB_PASS}';
  ELSE
    ALTER ROLE ${LOCAL_DB_USER} WITH PASSWORD '${LOCAL_DB_PASS}';
  END IF;
END \$\$;
SQL

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${LOCAL_DB_NAME}'" | grep -q 1; then
  sudo -u postgres createdb -O "${LOCAL_DB_USER}" "${LOCAL_DB_NAME}"
fi

# Restrict Redis strictly to loopback with password & appendonly persistence
REDIS_CONF="/etc/redis/redis.conf"
sed -i 's/^bind .*/bind 127.0.0.1 ::1/' "${REDIS_CONF}"
sed -i 's/^protected-mode .*/protected-mode yes/' "${REDIS_CONF}"
sed -i 's/^appendonly .*/appendonly yes/' "${REDIS_CONF}"
grep -q '^requirepass ' "${REDIS_CONF}" && sed -i "s/^requirepass .*/requirepass ${LOCAL_REDIS_PASS}/" "${REDIS_CONF}" || echo "requirepass ${LOCAL_REDIS_PASS}" >> "${REDIS_CONF}"
systemctl restart redis-server

# Verify PostgreSQL listens only on localhost
grep -qE "^listen_addresses" "/etc/postgresql/${PG_MAJOR}/main/postgresql.conf" || echo "listen_addresses = 'localhost'" >> "/etc/postgresql/${PG_MAJOR}/main/postgresql.conf"
sed -i "s/^listen_addresses.*/listen_addresses = 'localhost'/" "/etc/postgresql/${PG_MAJOR}/main/postgresql.conf"
systemctl reload postgresql

echo "=== [6/8] Setting up app user & cloning/building Krikbuzz Live ==="
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin "${APP_USER}"
fi

if [[ ! -d "${APP_DIR}/.git" ]]; then
  git clone --branch main "${REPO_URL}" "${APP_DIR}"
else
  git -C "${APP_DIR}" fetch origin main
  git -C "${APP_DIR}" checkout main
  git -C "${APP_DIR}" pull --ff-only origin main
fi

chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"
sudo -u "${APP_USER}" bash -c "cd '${APP_DIR}' && npm ci && npm run db:generate && npm run build"

echo "=== [7/8] Configuring backend.env template (if missing), systemd & Caddy ==="
if [[ ! -f "${ENV_FILE}" ]]; then
  umask 077
  JWT_VAL="$(openssl rand -hex 32)"
  cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
PORT=4000
DATABASE_URL=postgresql://${LOCAL_DB_USER}:${LOCAL_DB_PASS}@127.0.0.1:5432/${LOCAL_DB_NAME}?schema=public
REDIS_ENABLED=true
REDIS_URL=redis://:${LOCAL_REDIS_PASS}@127.0.0.1:6379
INSTANCE_ID=azure-vm-1
FRONTEND_URL=https://${PUBLIC_HOSTNAME}
CORS_ORIGINS=https://${PUBLIC_HOSTNAME}
JWT_SECRET=${JWT_VAL}
JWT_EXPIRES_IN=7d
AI_PROVIDER=gemini
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
AI_COMMENTARY_ENABLED=true
AI_COMMENTARY_MAX_REQUESTS_PER_DAY=1000
AI_COMMENTARY_BATCH_SIZE=12
AI_COMMENTARY_BATCH_WAIT_MS=24000
AI_COMMENTARY_CONCURRENCY=2
AI_COMMENTARY_MAX_QUEUE=120
BALL_INTERVAL_MS=3000
DEMO_MATCH_ID=demo
SIMULATOR_ENABLED=true
AI_WORKER_ENABLED=true
VAPID_PUBLIC_KEY=REPLACE_WITH_VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY=REPLACE_WITH_VAPID_PRIVATE_KEY
VAPID_SUBJECT=mailto:your-email@example.com
LOG_LEVEL=info
EOF
  chmod 600 "${ENV_FILE}"
  chown root:"${APP_USER}" "${ENV_FILE}"
  chmod 640 "${ENV_FILE}"
  echo "Created ${ENV_FILE} — populate GEMINI_API_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT before starting."
else
  echo "Preserved existing ${ENV_FILE}."
fi

cp "${APP_DIR}/deploy/azure/krikbuzz-live.service" /etc/systemd/system/krikbuzz-live.service
systemctl daemon-reload
systemctl enable krikbuzz-live.service

mkdir -p /var/log/caddy
chown caddy:caddy /var/log/caddy
sed "s|__PUBLIC_HOSTNAME__|${PUBLIC_HOSTNAME}|g" "${APP_DIR}/deploy/azure/Caddyfile.template" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy

echo "=== [8/8] Configuring UFW firewall (allow 22, 80, 443 ONLY) ==="
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "=== SETUP COMPLETE ==="
echo "Next steps:"
echo "  1. Edit ${ENV_FILE} with your real GEMINI_API_KEY, VAPID keys, and VAPID_SUBJECT."
echo "  2. Run backup-and-migrate-neon.sh (read-only Neon backup -> local Postgres 16 restore + verification)."
echo "  3. Start app: sudo systemctl start krikbuzz-live && sudo journalctl -u krikbuzz-live -n 30 --no-pager"
echo "  4. Verify: https://${PUBLIC_HOSTNAME}/api/health"
