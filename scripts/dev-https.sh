#!/usr/bin/env bash
# Turns on HTTPS for the local gateway (port 8443), so phones on the same Wi-Fi can use
# "Use my location" and the courier GPS: browsers only allow geolocation on HTTPS pages
# (or on localhost itself).
#
#   ./scripts/dev-https.sh                 # certificate for localhost + this machine's LAN IPs
#   ./scripts/dev-https.sh 192.168.1.50    # add more IPs / host names
#
# Uses mkcert when installed (trusted certificate, no warnings once its CA is installed on
# the phone: `mkcert -CAROOT` shows the file), otherwise openssl (self-signed: the phone
# shows a warning once, tap "Advanced" -> "Proceed"). Then restarts the gateway.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/../deploy/compose" && pwd)"
CERTS="$DIR/certs"
mkdir -p "$CERTS"

lan_ips() {
  if command -v ip >/dev/null; then
    # skip Docker's own bridges: phones cannot reach them
    ip -4 -o addr show scope global | grep -vE ' (docker[0-9]*|br-[0-9a-f]+|veth[^ ]*) ' | awk '{print $4}' | cut -d/ -f1
  elif command -v ipconfig >/dev/null; then          # macOS
    for i in en0 en1; do ipconfig getifaddr "$i" 2>/dev/null || true; done
  fi
}
mapfile -t NAMES < <( { echo localhost; echo 127.0.0.1; lan_ips; printf '%s\n' "$@"; } | awk 'NF && !seen[$0]++')

if command -v mkcert >/dev/null; then
  mkcert -cert-file "$CERTS/damdi.crt" -key-file "$CERTS/damdi.key" "${NAMES[@]}"
else
  SAN=$(for n in "${NAMES[@]}"; do
          if [[ $n =~ ^[0-9.]+$ ]]; then printf 'IP:%s,' "$n"; else printf 'DNS:%s,' "$n"; fi
        done | sed 's/,$//')
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=damdi-local" \
    -addext "subjectAltName=$SAN" -keyout "$CERTS/damdi.key" -out "$CERTS/damdi.crt" 2>/dev/null
  echo "Self-signed certificate created (openssl). Install mkcert for a trusted one."
fi
chmod 644 "$CERTS/damdi.key" "$CERTS/damdi.crt"   # the gateway runs as an unprivileged user
cp "$DIR/gateway/https.conf" "$CERTS/https.conf"

docker compose -f "$DIR/docker-compose.yml" restart gateway >/dev/null
PORT=$(grep -E '^GATEWAY_HTTPS_HOST_PORT=' "$DIR/.env" 2>/dev/null | cut -d= -f2); PORT=${PORT:-8443}
echo "HTTPS is on. Open one of these on your phone (same Wi-Fi):"
for n in "${NAMES[@]}"; do [[ $n == localhost || $n == 127.0.0.1 ]] || echo "  https://$n:$PORT"; done
echo "  https://localhost:$PORT (this computer)"
echo "To turn HTTPS off again: rm $CERTS/{damdi.crt,damdi.key,https.conf} && docker compose restart gateway"
