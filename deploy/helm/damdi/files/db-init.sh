#!/bin/sh
# Cloud version of deploy/compose/postgres-init.sh, run by the db-init Job before every
# install/upgrade. Same result (one database + one owner role per service, so no service can
# read another's tables), but safe to run again: it creates what's missing and re-sets the
# passwords (they're regenerated with the database every session).
#
# Connects as the managed server's admin user (on RDS: not a superuser, but allowed to create
# roles and databases). PGHOST, PGUSER, PGPASSWORD, PGSSLMODE come from the Job's environment.
set -eu
export PGDATABASE=postgres

ensure_db() {
  db="$1"; usr="$2"; pass="$3"
  psql -v ON_ERROR_STOP=1 -q -v db="$db" -v usr="$usr" -v pass="$pass" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'usr')
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'usr') \gexec
ALTER ROLE :"usr" WITH LOGIN PASSWORD :'pass';
-- PostgreSQL 16+: to create a database OWNED by another role, the admin must be a member of it.
GRANT :"usr" TO CURRENT_USER;
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'usr')
 WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'db') \gexec
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
  echo "database $db / role $usr ready"
}

ensure_db damdi_restaurant "$RESTAURANT_DB_USER" "$RESTAURANT_DB_PASSWORD"
ensure_db damdi_order      "$ORDER_DB_USER"      "$ORDER_DB_PASSWORD"
ensure_db damdi_courier    "$COURIER_DB_USER"    "$COURIER_DB_PASSWORD"
