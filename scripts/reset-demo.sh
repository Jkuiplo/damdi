#!/usr/bin/env bash
# Puts the local stack back to the demo state in one command:
# empty databases -> Flyway re-creates the schema and loads the dev seed on start,
# and the photo buckets are emptied. The buckets themselves (and their webhook to the
# photo verifier) are kept. Everything else (containers, images, certificates) stays.
#
#   ./scripts/reset-demo.sh          # asks first
#   ./scripts/reset-demo.sh --yes    # no question (scripts, CI)
#
# Refuses to run when the stack is configured with a profile other than "dev":
# only the dev profile has seed data, and wiping anything else is never a demo reset.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/../deploy/compose" && pwd)"
ENV_FILE="$DIR/.env"
compose() { docker compose --progress quiet -f "$DIR/docker-compose.yml" "$@"; }
env_value() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

[[ -f $ENV_FILE ]] || { echo "No $ENV_FILE: copy .env.example to .env first." >&2; exit 1; }
PROFILE=$(env_value SPRING_PROFILES_ACTIVE); PROFILE=${SPRING_PROFILES_ACTIVE:-${PROFILE:-dev}}
if [[ $PROFILE != dev ]]; then
  echo "Refusing to reset: SPRING_PROFILES_ACTIVE=$PROFILE (only 'dev' has demo data)." >&2
  exit 1
fi

if [[ ${1:-} != --yes ]]; then
  read -r -p "This deletes ALL local orders, users and photos and restores the demo data. Continue? [y/N] " ok
  [[ $ok == y || $ok == Y ]] || { echo "Nothing changed."; exit 0; }
fi

SERVICES=(restaurant-service order-service courier-service)
echo "1/4 Stopping the services..."
compose stop "${SERVICES[@]}" >/dev/null

echo "2/4 Re-creating the databases..."
compose up -d --wait postgres >/dev/null
reset_db() {   # same statements as postgres-init.sh, minus creating the role (it still exists)
  compose exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -v db="$1" -v usr="$2"' \
    _ "$1" "$2" <<'SQL'
DROP DATABASE IF EXISTS :"db" WITH (FORCE);
CREATE DATABASE :"db" OWNER :"usr";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
}
reset_db damdi_restaurant "$(env_value RESTAURANT_DB_USER)"
reset_db damdi_courier    "$(env_value COURIER_DB_USER)"
reset_db damdi_order      "$(env_value ORDER_DB_USER)"

echo "3/4 Emptying the photo and picture buckets, loading the demo pictures..."
compose up -d --wait minio >/dev/null
# minio-init already has the endpoint, keys and bucket names in its environment
compose run --rm -T --no-deps --entrypoint sh minio-init -c '
  mc alias set local "$S3_ENDPOINT" "$S3_ACCESS_KEY" "$S3_SECRET_KEY" >/dev/null
  for b in "$S3_BUCKET_RAW" "$S3_BUCKET_PROCESSED" "$S3_BUCKET_IMAGES"; do
    mc rm --recursive --force "local/$b" >/dev/null 2>&1 || true   # an empty bucket is fine
  done'
compose run --rm -T --no-deps minio-init >/dev/null   # buckets, rules and the demo pictures again

echo "4/4 Starting the services (Flyway loads the schema and the seed)..."
compose up -d >/dev/null   # the whole stack, in case it was not running
# --wait only on long-running containers: it counts the one-shot minio-init exiting as a failure
compose up -d --wait "${SERVICES[@]}" gateway >/dev/null

cat <<'TXT'
Done. Demo accounts (password demo1234):
  customer@damdi.kz   customer2@damdi.kz        customers A and B
  staff@damdi.kz      staff2@damdi.kz           kitchen of Tandyr & Co / Plov Republic
  owner@damdi.kz      owner2@damdi.kz           owners of Tandyr & Co / Plov Republic
  courier@damdi.kz    courier2@damdi.kz   courier3@damdi.kz
  admin@damdi.kz
TXT
