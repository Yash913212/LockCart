#!/bin/bash
# monitor-locks.sh template (for PostgreSQL)

PG_USER="user"
PG_DB="inventory_db"

while true; do
  echo "--- Active Locks at $(date) ---"
  docker exec lockcart-db-1 psql -U $PG_USER -d $PG_DB -c "SELECT relation::regclass, locktype, mode, granted FROM pg_locks WHERE pid IN (SELECT pid FROM pg_stat_activity WHERE datname = '$PG_DB');" 2>/dev/null || psql -U $PG_USER -d $PG_DB -h localhost -c "SELECT relation::regclass, locktype, mode, granted FROM pg_locks WHERE pid IN (SELECT pid FROM pg_stat_activity WHERE datname = '$PG_DB');"
  sleep 2
done
