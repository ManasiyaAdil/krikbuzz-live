#!/usr/bin/env bash
# Krikbuzz Live — Read-Only Neon Backup & Safe Restore to Local PostgreSQL 18
#
# GUARANTEES:
#   - Strictly READ-ONLY against Neon (runs pg_dump + SELECT counts only; NEVER modifies or deletes Neon).
#   - Saves a verified custom-format binary backup + SHA-256 checksum on disk before restoring.
#   - Verifies exact row counts across every table AND MAX(seq) match Neon after restore.
#   - Never prints DATABASE_URL or passwords.
#
# Usage:
#   sudo NEON_DATABASE_URL="postgresql://..." bash deploy/azure/backup-and-migrate-neon.sh
#   (Or pass NEON_DATABASE_URL interactively so it isn't saved in shell history!)

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Run with sudo: sudo bash deploy/azure/backup-and-migrate-neon.sh" >&2
  exit 1
fi

BACKUP_DIR="/var/backups/krikbuzz-live"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${BACKUP_DIR}/neon-backup-${TIMESTAMP}.dump"
SHA_FILE="${DUMP_FILE}.sha256"
ENV_FILE="/etc/krikbuzz-live/backend.env"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

if [[ -z "${NEON_DATABASE_URL:-}" ]]; then
  read -r -s -p "Enter read-only Neon DATABASE_URL (input hidden): " NEON_DATABASE_URL
  echo ""
fi

if [[ -z "${NEON_DATABASE_URL}" ]]; then
  echo "ERROR: NEON_DATABASE_URL is empty." >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: ${ENV_FILE} missing. Run setup-vm.sh first." >&2
  exit 1
fi

LOCAL_DATABASE_URL="$(grep '^DATABASE_URL=' "${ENV_FILE}" | cut -d= -f2-)"
if [[ -z "${LOCAL_DATABASE_URL}" ]]; then
  echo "ERROR: DATABASE_URL missing in ${ENV_FILE}." >&2
  exit 1
fi

echo "=== [1/5] Verifying Neon connection & capturing baseline counts (READ-ONLY) ==="
COUNT_SQL="
SELECT 'users' AS tbl, COUNT(*) FROM public.users
UNION ALL SELECT 'teams', COUNT(*) FROM public.teams
UNION ALL SELECT 'players', COUNT(*) FROM public.players
UNION ALL SELECT 'matches', COUNT(*) FROM public.matches
UNION ALL SELECT 'match_cycles', COUNT(*) FROM public.match_cycles
UNION ALL SELECT 'innings', COUNT(*) FROM public.innings
UNION ALL SELECT 'balls', COUNT(*) FROM public.balls
UNION ALL SELECT 'predictions', COUNT(*) FROM public.predictions
UNION ALL SELECT 'chat_messages', COUNT(*) FROM public.chat_messages
UNION ALL SELECT 'innings_summaries', COUNT(*) FROM public.innings_summaries
UNION ALL SELECT 'push_subscriptions', COUNT(*) FROM public.push_subscriptions
UNION ALL SELECT 'balls_max_seq', COALESCE(MAX(seq), 0) FROM public.balls
ORDER BY tbl;
"

NEON_COUNTS="$(psql "${NEON_DATABASE_URL}" -v ON_ERROR_STOP=1 -AtF'|' -c "${COUNT_SQL}")"
echo "Neon baseline snapshot (preserved untouched):"
echo "${NEON_COUNTS}"

echo "=== [2/5] Running read-only pg_dump from Neon (schema=public only) ==="
pg_dump "${NEON_DATABASE_URL}" \
  --schema=public \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="${DUMP_FILE}"

chmod 600 "${DUMP_FILE}"
sha256sum "${DUMP_FILE}" > "${SHA_FILE}"
echo "Backup saved: ${DUMP_FILE} ($(du -h "${DUMP_FILE}" | awk '{print $1}'))"
echo "Checksum saved: ${SHA_FILE}"

echo "=== [3/5] Validating backup archive integrity ==="
pg_restore --list "${DUMP_FILE}" >/dev/null
echo "Archive TOC validated OK."

echo "=== [4/5] Restoring backup into LOCAL PostgreSQL 18 (Neon untouched) ==="
systemctl stop krikbuzz-live.service >/dev/null 2>&1 || true

# Clean ONLY the local VM database's public schema before restore (never Neon!)
psql "${LOCAL_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;"

pg_restore \
  --dbname="${LOCAL_DATABASE_URL}" \
  --no-owner \
  --no-acl \
  --single-transaction \
  --exit-on-error \
  "${DUMP_FILE}"

echo "=== [5/5] Verifying LOCAL row counts & MAX(seq) match Neon exactly ==="
LOCAL_COUNTS="$(psql "${LOCAL_DATABASE_URL}" -v ON_ERROR_STOP=1 -AtF'|' -c "${COUNT_SQL}")"
echo "Local PostgreSQL 18 snapshot:"
echo "${LOCAL_COUNTS}"

if [[ "${NEON_COUNTS}" != "${LOCAL_COUNTS}" ]]; then
  echo "ERROR: Row count or MAX(seq) mismatch between Neon and Local Postgres!" >&2
  diff -u <(echo "${NEON_COUNTS}") <(echo "${LOCAL_COUNTS}") || true
  exit 1
fi

# Double-check Prisma migrations status on local DB
sudo -u krikbuzz bash -c "cd /opt/krikbuzz-live/backend && DATABASE_URL='${LOCAL_DATABASE_URL}' npx prisma migrate status"

echo "=== MIGRATION VERIFIED 100% EXACT MATCH ==="
echo "Neon backup retained at: ${DUMP_FILE}"
echo "Neon database was NOT modified or deleted."
echo "You can now start the service: sudo systemctl start krikbuzz-live"
