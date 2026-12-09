#!/usr/bin/env bash
# Local check for 20261209200000_baby_future_fund_gifts.sql (not run in CI).
# Needs PostgreSQL 16 binaries (initdb, pg_ctl, psql) and pgcrypto. Starts a
# throwaway cluster, loads stub.sql (a minimal stand-in for the live schema the
# migration touches), applies the migration twice, then runs checks.sh, the
# role-by-role RLS / RPC / storage / cron checks.
#   bash supabase/tests/gifts_rls/run.sh
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
D=/var/tmp/gf-pg
if [ ! -d "$D/data" ]; then
  mkdir -p "$D" && chown postgres "$D" 2>/dev/null || true
  su postgres -c "$BIN/initdb -D $D/data -U postgres -A trust >/dev/null" 2>/dev/null || "$BIN/initdb" -D "$D/data" -U postgres -A trust >/dev/null
fi
su postgres -c "$BIN/pg_ctl -D $D/data -o '-p 54329 -k $D' -l $D/log start" >/dev/null 2>&1 || true
sleep 1
P="psql -h $D -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "DROP DATABASE IF EXISTS t" -c "CREATE DATABASE t"
$P -d t -f "$HERE/stub.sql"
for i in 1 2; do $P -d t -1 -f "$ROOT/supabase/migrations/20261209200000_baby_future_fund_gifts.sql" >/dev/null 2>&1; done
echo "migration applied twice"
bash "$HERE/checks.sh"
