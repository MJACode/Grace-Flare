#!/usr/bin/env bash
# Local check for the Baby Future Fund migrations (not run in CI):
#   20261209200000_baby_future_fund_gifts.sql   -> checks.sh
#   20261210120000_future_fund_redesign.sql     -> checks_redesign.sh
# Needs PostgreSQL 16 binaries (initdb, pg_ctl, psql) and pgcrypto. Starts a
# throwaway cluster, loads stub.sql (a minimal stand-in for the live schema the
# migrations touch), applies 20260930000000_finance_account_finder.sql (the
# child_account_status / child_finance_finder tables) and helper.sql (live's
# can_manage_child_finance), applies each gifts migration twice (idempotency),
# then runs the role-by-role RLS / RPC / storage / cron checks.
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
P="env PGOPTIONS=-cclient_min_messages=warning psql -h $D -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
M="$ROOT/supabase/migrations"
$P -c "DROP DATABASE IF EXISTS t" -c "CREATE DATABASE t"
$P -d t -f "$HERE/stub.sql"
$P -d t -1 -f "$M/20260930000000_finance_account_finder.sql" >/dev/null
$P -d t -f "$HERE/helper.sql"
for i in 1 2; do $P -d t -1 -f "$M/20261209200000_baby_future_fund_gifts.sql" >/dev/null; done
for i in 1 2; do $P -d t -1 -f "$M/20261210120000_future_fund_redesign.sql" >/dev/null; done
echo "migrations applied twice"
rc=0
bash "$HERE/checks.sh" || rc=1
bash "$HERE/checks_redesign.sh" || rc=1
exit $rc
