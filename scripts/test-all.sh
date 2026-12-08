#!/usr/bin/env bash
# Runs every test suite and prints one summary line per suite.
#
#   ./scripts/test-all.sh           # unit tests only: 3 services, photo verifier, frontend
#   ./scripts/test-all.sh --e2e     # + against the running stack: smoke test and Playwright
#
# For --e2e the stack must be up (docker compose up -d). Playwright uses its own Chromium
# (cd e2e && npm run install-browser) unless CHROMIUM_PATH points to an installed one.
# Stops at the first failing suite and shows its output.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG="$(mktemp)"; trap 'rm -f "$LOG"' EXIT

run() {   # run <name> <dir> <command...>
  local name=$1 dir=$2; shift 2
  printf '%-22s' "$name"
  local start=$SECONDS
  if (cd "$ROOT/$dir" && "$@") >"$LOG" 2>&1; then
    echo "ok  ($((SECONDS - start)) s)"
  else
    echo "FAILED"; echo "----- output of $name -----"; tail -80 "$LOG"; exit 1
  fi
}

run restaurant-service services/restaurant-service ./mvnw -q -B test
run order-service      services/order-service      ./mvnw -q -B test
run courier-service    services/courier-service    ./mvnw -q -B test
run photo-verifier     functions/photo-verifier    sh -c 'npm ci --no-audit --no-fund && npm test'
run frontend           frontend                    sh -c 'npm ci --no-audit --no-fund && npm test && npm run build'

if [[ ${1:-} == --e2e ]]; then
  run smoke-test       .                           ./scripts/smoke-test.sh
  run playwright       e2e                         sh -c 'npm ci --no-audit --no-fund && npx playwright test --reporter=line'
fi
echo "All suites passed."
