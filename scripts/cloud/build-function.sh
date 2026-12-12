#!/usr/bin/env bash
# Builds the photo-verifier Lambda package: compiled JavaScript + production dependencies,
# in functions/photo-verifier/build/lambda/. Terraform (infra/aws/serverless) zips that folder
# and uploads it. Run it before `terraform plan` there, and again after changing the function.
#
#   ./scripts/cloud/build-function.sh
set -euo pipefail
cd "$(dirname "$0")/../../functions/photo-verifier"

echo "== Tests and compile"
npm ci --no-audit --no-fund >/dev/null
npm test >/dev/null && echo "tests ok"

echo "== Lambda package"
out=build/lambda
rm -rf "$out" && mkdir -p "$out"
cp -r dist/src/. "$out/"                       # handler.js, config.js, verifier/ ...
cp package.json package-lock.json "$out/"      # "type": "module" = ES modules
(cd "$out" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null && rm package-lock.json)
# The local server is not needed in Lambda.
rm -f "$out/local-server.js"
echo "$(du -sh "$out" | cut -f1) in $out  (entry point: handler.handler)"
