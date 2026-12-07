#!/bin/sh
# Runs once, on the first start of an empty Postgres volume.
# Creates one database + one owner role per service, so no service can read
# another service's tables. This mirrors a managed Postgres cluster in the cloud,
# where each service also gets its own database and credentials.
# Passwords come from env vars (see .env.example), never from this file.
set -eu

create_db() {
  db="$1"; user="$2"; pass="$3"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
       -v db="$db" -v usr="$user" -v pass="$pass" <<'SQL'
CREATE ROLE :"usr" LOGIN PASSWORD :'pass';
CREATE DATABASE :"db" OWNER :"usr";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
}

create_db damdi_restaurant "$RESTAURANT_DB_USER" "$RESTAURANT_DB_PASSWORD"
create_db damdi_courier    "$COURIER_DB_USER"    "$COURIER_DB_PASSWORD"
create_db damdi_order      "$ORDER_DB_USER"      "$ORDER_DB_PASSWORD"
