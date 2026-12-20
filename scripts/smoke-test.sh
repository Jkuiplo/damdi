#!/usr/bin/env bash
# End-to-end smoke test: drives one order through its whole life cycle using only
# the public API behind the gateway (the same calls the web app makes).
#
#   ./scripts/smoke-test.sh                    # against http://localhost:8080
#   BASE_URL=https://staging.example ./scripts/smoke-test.sh
#
# Needs: bash, curl, jq. Uses the demo accounts from the dev seed (password demo1234).
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
PASSWORD="${DEMO_PASSWORD:-demo1234}"
RESTAURANT_ID="11111111-0000-4000-8000-000000000001"   # Tandyr & Co (seed)
RUN_ID="smoke-$(date +%s)"                              # correlation id prefix: grep the logs for it
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pass=0
ok()   { pass=$((pass + 1)); printf '  \033[32m✓\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# call METHOD PATH TOKEN [JSON_BODY] -> body in $TMP/body, HTTP code in $STATUS
call() {
  local method=$1 path=$2 token=${3:-} body=${4:-}
  local args=(-sS -o "$TMP/body" -w '%{http_code}' -X "$method" "$BASE_URL$path"
              -H "X-Request-Id: $RUN_ID-$RANDOM")
  [[ -n $token ]] && args+=(-H "Authorization: Bearer $token")
  [[ -n $body ]]  && args+=(-H 'Content-Type: application/json' --data "$body")
  STATUS=$(curl "${args[@]}")
}

# expect CODE METHOD PATH TOKEN [BODY] -> prints the body; stops the test on any other status
expect() {
  local want=$1; shift
  call "$@"
  # The gateway allows ~30 logins a minute per IP; when other test runs used them up, wait like a
  # client would. (An account lock is a different 429, "Too many wrong passwords", and is not retried.)
  local tries=0
  while [[ $STATUS == 429 && $want != 429 ]] && grep -q 'Too many login attempts' "$TMP/body" && (( tries++ < 30 )); do
    sleep 3; call "$@"
  done
  [[ $STATUS == "$want" ]] || fail "$1 $2: expected HTTP $want, got $STATUS: $(cat "$TMP/body")"
  cat "$TMP/body"
}

# check MESSAGE JQ_FILTER JSON -> passes if the filter is true for the JSON, otherwise stops the test
check() {
  jq -e "$2" <<<"$3" >/dev/null || fail "$1 (filter $2 on: ${3:0:300})"
  ok "$1"
}

login() {
  expect 200 POST /api/auth/login "" "{\"email\":\"$1\",\"password\":\"$PASSWORD\"}" | jq -r .token
}

step "1. Gateway and services are up"
expect 200 GET /health "" >/dev/null && ok "gateway healthy"
R=$(expect 200 GET /api/restaurants ""); check "restaurant-service reachable (public list)" 'length > 0' "$R"
expect 401 GET /api/orders/my "" >/dev/null && ok "order-service rejects calls without a token"
expect 404 POST /internal/photos/result "" '{}' >/dev/null && ok "/internal/** is not exposed by the gateway"

step "2. Log in as every role"
CUSTOMER=$(login customer@damdi.kz); STAFF=$(login staff@damdi.kz); COURIER=$(login courier@damdi.kz)
OWNER=$(login owner@damdi.kz); ADMIN=$(login admin@damdi.kz); OTHER_STAFF=$(login staff2@damdi.kz)
ok "customer, staff, courier, owner, admin tokens issued"
expect 401 POST /api/auth/login "" '{"email":"customer@damdi.kz","password":"wrong-password"}' >/dev/null && ok "wrong password -> 401"

step "3. Customer places an order"
MENU=$(expect 200 GET "/api/restaurants/$RESTAURANT_ID/menu" "")
check "unqualified menu still serves source" '.restaurant.name != "" and (.restaurant | has("language") | not)' "$MENU"
LOCALIZED=$(expect 200 GET "/api/restaurants/$RESTAURANT_ID/menu?lang=kk" "")
check "localized menu has names and language metadata" '.restaurant.language and ([.categories[], .categories[].items[]] | all(.language and (.name|length)>0))' "$LOCALIZED"
FALLBACK=$(expect 200 GET "/api/restaurants/$RESTAURANT_ID?lang=zz" "")
[[ $(jq -r .name <<<"$FALLBACK") == $(jq -r .restaurant.name <<<"$MENU") ]] || fail "unsupported language changed source"
ok "unsupported language falls back to source"
ITEMS=$(jq -c '[.categories[].items[] | select(.available)][:2] | map({menuItemId: .id, quantity: 2})' <<<"$MENU")
EXPECTED_FOOD=$(jq '[.categories[].items[] | select(.available)][:2] | map(.priceMinor * 2) | add' <<<"$MENU")
ORDER=$(expect 201 POST /api/orders "$CUSTOMER" "{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":$ITEMS,
  \"dropoffAddress\":\"Smoke test, Mangilik El Ave 20\",\"dropoffLat\":51.1220,\"dropoffLng\":71.4400}")
ORDER_ID=$(jq -r .id <<<"$ORDER")
[[ $(jq -r .status <<<"$ORDER") == CREATED ]] || fail "new order is not CREATED"
[[ $(jq .itemsTotalMinor <<<"$ORDER") == "$EXPECTED_FOOD" ]] || fail "server-side price mismatch"
ok "order ${ORDER_ID:0:8} created, prices computed by the server ($(jq .totalMinor <<<"$ORDER") tiyn)"
expect 400 POST /api/orders "$CUSTOMER" "{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":[]}" >/dev/null && ok "invalid order -> 400"
R=$(expect 400 POST /api/orders "$CUSTOMER" "{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":$ITEMS,
  \"dropoffAddress\":\"Almaty\",\"dropoffLat\":43.2380,\"dropoffLng\":76.9460}")
check "address in another city -> 400 (too far)" '.detail | test("too far")' "$R"

step "4. Restaurant staff works the order"
expect 403 POST "/api/orders/$ORDER_ID/transitions" "$CUSTOMER" '{"to":"ACCEPTED"}' >/dev/null && ok "customer cannot accept (403)"
STAFF_VIEW=$(expect 200 GET "/api/orders/$ORDER_ID" "$STAFF")
check "staff sees the order without financial data" '.totalMinor == null and .itemsTotalMinor == null' "$STAFF_VIEW"
for s in ACCEPTED PREPARING READY; do
  expect 200 POST "/api/orders/$ORDER_ID/transitions" "$STAFF" "{\"to\":\"$s\"}" >/dev/null
done
ok "CREATED -> ACCEPTED -> PREPARING -> READY"
expect 409 POST "/api/orders/$ORDER_ID/transitions" "$STAFF" '{"to":"PREPARING"}' >/dev/null && ok "going backwards -> 409"

step "5. Courier takes and picks up the order"
expect 200 PATCH /api/couriers/me/availability "$COURIER" '{"available":true}' >/dev/null && ok "courier online"
R=$(expect 200 GET /api/orders/available "$COURIER"); check "order listed as available" "any(.id == \"$ORDER_ID\")" "$R"
expect 200 POST "/api/deliveries/$ORDER_ID/claim" "$COURIER" >/dev/null && ok "claimed"
expect 204 PUT /api/couriers/me/location "$COURIER" '{"lat":51.1670,"lng":71.4240,"heading":90}' >/dev/null && ok "position sent"
expect 200 POST "/api/orders/$ORDER_ID/transitions" "$COURIER" '{"to":"PICKED_UP"}' >/dev/null && ok "READY -> PICKED_UP"
TRACK=$(expect 200 GET "/api/deliveries/$ORDER_ID/tracking" "$CUSTOMER")
check "customer sees the courier's live position" '.courierLocation.lat == 51.167' "$TRACK"
expect 404 GET "/api/deliveries/$ORDER_ID/tracking" "$OTHER_STAFF" >/dev/null && ok "staff of another restaurant cannot track it (404: existence not revealed)"
R=$(expect 200 GET "/api/routes?fromLat=51.1670&fromLng=71.4240&toLat=51.1220&toLng=71.4400" "$CUSTOMER")
check "road route available ($(jq -r .provider <<<"$R"))" '.coordinates | length > 1' "$R"
R=$(expect 200 GET "/api/geocode/reverse?lat=51.1283&lng=71.4305" "$CUSTOMER")
check "address lookup answers (provider $(jq -r .provider <<<"$R"), label: $(jq -r '.label // "none"' <<<"$R"))" 'has("label")' "$R"

step "6. Delivery photo -> storage event -> verifier -> DELIVERED"
# A real food photo: the local mock verifier accepts it (a JPEG of 10 KB..10 MB), and so does
# Amazon Rekognition in the cloud (it sees "Burger", "Food").
cp "$(dirname "$0")/../deploy/compose/seed-images/burger-lab.jpg" "$TMP/photo.jpg"
UPLOAD=$(expect 200 POST "/api/deliveries/$ORDER_ID/photos/upload-url" "$COURIER" '{"contentType":"image/jpeg"}')
mapfile -t HEADERS < <(jq -r '.headers | to_entries[] | "-H\n\(.key): \(.value)"' <<<"$UPLOAD")
PUT_URL=$(jq -r .url <<<"$UPLOAD")
[[ $PUT_URL == /* ]] && PUT_URL="$BASE_URL$PUT_URL"   # local: relative URL through the gateway
PUT_STATUS=$(curl -sS -o /dev/null -w '%{http_code}' -X "$(jq -r .method <<<"$UPLOAD")" "${HEADERS[@]}" \
  --data-binary "@$TMP/photo.jpg" "$PUT_URL")
[[ $PUT_STATUS == 200 ]] || fail "upload to storage failed: HTTP $PUT_STATUS"
ok "photo uploaded to object storage with the presigned PUT (services never see the bytes)"
for _ in $(seq 1 30); do
  STATUS_NOW=$(expect 200 GET "/api/orders/$ORDER_ID" "$CUSTOMER" | jq -r .status)
  [[ $STATUS_NOW == DELIVERED ]] && break
  sleep 1
done
[[ $STATUS_NOW == DELIVERED ]] || fail "order not DELIVERED after 30 s (status $STATUS_NOW)"
ok "photo verified asynchronously, order DELIVERED"
R=$(expect 200 GET "/api/deliveries/$ORDER_ID/photos" "$CUSTOMER"); check "customer sees the verified photo" '.[0].status == "VERIFIED"' "$R"

step "7. Reporting and admin"
TODAY=$(date +%F)
R=$(expect 200 GET "/api/analytics/restaurants/$RESTAURANT_ID?from=$TODAY&to=$TODAY" "$OWNER")
check "owner analytics include today's delivery" '.ordersDelivered >= 1' "$R"
expect 403 GET "/api/analytics/restaurants/11111111-0000-4000-8000-000000000002?from=$TODAY&to=$TODAY" "$OWNER" >/dev/null \
  && ok "owner cannot read another restaurant (403)"
expect 403 GET /api/admin/orders "$STAFF" >/dev/null && ok "admin API closed to staff (403)"
HISTORY=$(expect 200 GET "/api/orders/$ORDER_ID" "$ADMIN" | jq -r '[.history[].to] | join(" -> ")')
ok "audit trail: $HISTORY"

step "8. Accounts and audit log"
R=$(expect 403 POST /api/auth/login "" "{\"email\":\"blocked@damdi.kz\",\"password\":\"$PASSWORD\"}")
check "blocked account -> 403 with a reason" '.detail | test("blocked")' "$R"
R=$(expect 200 GET /api/auth/me "$CUSTOMER"); check "own profile readable" '.mustChangePassword == false' "$R"
expect 400 POST /api/auth/password "$CUSTOMER" '{"newPassword":"new-password-1"}' >/dev/null \
  && ok "password change without the current password -> 400"
R=$(expect 200 GET "/api/admin/audit?targetType=USER&size=5" "$ADMIN"); check "admin reads the audit log" '.content | length > 0' "$R"
expect 403 GET /api/admin/audit "$STAFF" >/dev/null && ok "audit log closed to staff (403)"

step "9. Restaurant management"
R=$(expect 200 GET "/api/restaurants/$RESTAURANT_ID" ""); check "restaurant shows whether it is open" '.openNow == true' "$R"
R=$(expect 200 PATCH "/api/restaurants/$RESTAURANT_ID/accepting-orders" "$OWNER" '{"acceptingOrders":false}')
check "owner pauses taking orders" '.acceptingOrders == false and .openNow == false' "$R"
ORDER_BODY="{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":$ITEMS,\"dropoffAddress\":\"smoke $RUN_ID\",\"dropoffLat\":51.15,\"dropoffLng\":71.43}"
R=$(expect 400 POST /api/orders "$CUSTOMER" "$ORDER_BODY"); check "no orders while paused (400)" '.detail | test("not taking orders")' "$R"
expect 200 PATCH "/api/restaurants/$RESTAURANT_ID/accepting-orders" "$OWNER" '{"acceptingOrders":true}' >/dev/null && ok "owner resumes"
expect 403 PATCH "/api/restaurants/$RESTAURANT_ID/accepting-orders" "$STAFF" '{"acceptingOrders":false}' >/dev/null \
  && ok "staff cannot pause (403)"
R=$(expect 200 GET "/api/admin/restaurant-audit?restaurantId=$RESTAURANT_ID&size=5" "$ADMIN")
check "the pause is in the restaurant audit log" '[.content[].action] | index("RESTAURANT_PAUSED") != null' "$R"
expect 403 GET /api/admin/restaurant-audit "$OWNER" >/dev/null && ok "restaurant audit log closed to owners (403)"

step "10. Pictures (private bucket, presigned links)"
R=$(expect 200 GET "/api/restaurants/$RESTAURANT_ID" "")
check "restaurant picture is a signed link" '.imageUrl | test("X-Amz-Signature")' "$R"
PIC=$(jq -r .imageUrl <<<"$R")
[[ $PIC == /* ]] && PIC="$BASE_URL$PIC"
[[ $(curl -s -o /dev/null -w '%{http_code}' "$PIC") == 200 ]] && ok "signed link loads the picture" || fail "signed picture link"
[[ $(curl -s -o /dev/null -w '%{http_code}' "${PIC%%\?*}") == 403 ]] && ok "without a signature: 403 (private bucket)" \
  || fail "unsigned picture link should be 403"
PHOTO="$(dirname "$0")/../deploy/compose/seed-images/fries.jpg"
ITEM_ID=$(jq -r '[.categories[].items[] | select(.imageUrl == null)][0].id' <<<"$MENU")   # leaves the demo pictures alone
R=$(expect 200 POST "/api/restaurants/$RESTAURANT_ID/images/upload-url" "$OWNER" \
  "{\"target\":\"MENU_ITEM\",\"targetId\":\"$ITEM_ID\",\"contentType\":\"image/jpeg\",\"sizeBytes\":$(wc -c <"$PHOTO")}")
check "owner gets an upload link" '.key | startswith("incoming/")' "$R"
IMAGE_PUT=$(jq -r .uploadUrl <<<"$R")
[[ $IMAGE_PUT == /* ]] && IMAGE_PUT="$BASE_URL$IMAGE_PUT"
[[ $(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: image/jpeg' --data-binary "@$PHOTO" "$IMAGE_PUT") == 200 ]] \
  && ok "file uploaded straight to storage" || fail "upload to storage"
R=$(expect 200 PUT "/api/restaurants/$RESTAURANT_ID/items/$ITEM_ID/image" "$OWNER" "{\"key\":\"$(jq -r .key <<<"$R")\"}")
check "server checked it and the dish shows it" '.imageUrl | test("/images/")' "$R"
expect 200 DELETE "/api/restaurants/$RESTAURANT_ID/items/$ITEM_ID/image" "$OWNER" >/dev/null && ok "picture removed again"
expect 403 POST "/api/restaurants/$RESTAURANT_ID/images/upload-url" "$STAFF" \
  "{\"target\":\"RESTAURANT\",\"targetId\":\"$RESTAURANT_ID\",\"contentType\":\"image/jpeg\",\"sizeBytes\":1000}" >/dev/null \
  && ok "staff cannot change pictures (403)"

step "11. Dish details and ratings"
check "menu items carry nutrition and rating" '[.categories[].items[] | select(.nutrition != null and .rating != null)] | length > 0' "$MENU"
R=$(expect 200 GET "/api/orders/$ORDER_ID/ratings" "$CUSTOMER")
check "the delivered order can be rated" '.canRate == true' "$R"
DISH=$(jq -r '.dishes[0].menuItemId' <<<"$R")
count() { expect 200 GET "/api/restaurants/$RESTAURANT_ID/menu" "" | jq --arg d "$DISH" '.categories[].items[] | select(.id == $d) | .rating.count'; }
BEFORE=$(count)
R=$(expect 200 POST "/api/orders/$ORDER_ID/ratings" "$CUSTOMER" "{\"ratings\":[{\"menuItemId\":\"$DISH\",\"stars\":5}]}")
check "customer rates a dish" '.dishes[0].stars == 5' "$R"
# both sides agree: restaurant-service's count is exactly one more (also proves the seed totals match)
[[ $(count) == $((BEFORE + 1)) ]] && ok "dish rating count went from $BEFORE to $((BEFORE + 1))" || fail "rating count not updated"
expect 409 POST "/api/orders/$ORDER_ID/ratings" "$CUSTOMER" "{\"ratings\":[{\"menuItemId\":\"$DISH\",\"stars\":1}]}" >/dev/null \
  && ok "a rating is final (409 the second time)"
expect 404 GET "/api/orders/$ORDER_ID/ratings" "$(login customer2@damdi.kz)" >/dev/null && ok "another customer cannot see it (404)"

step "12. Checkout: quote, structured address, payment"
CART="{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":$ITEMS,\"dropoffLat\":51.1220,\"dropoffLng\":71.4400}"
QUOTE=$(expect 200 POST /api/orders/quote "$CUSTOMER" "$CART")
TOTAL=$(jq .totalMinor <<<"$QUOTE")
NEW_ORDER="${CART%\}},\"address\":{\"street\":\"Mangilik El\",\"building\":\"20\",\"apartment\":\"7\",\"floor\":\"3\"},
  \"contactPhone\":\"+77010000002\",\"paymentMethod\":\"CARD\""
expect 409 POST /api/orders "$CUSTOMER" "$NEW_ORDER,\"expectedTotalMinor\":$((TOTAL + 1))}" >/dev/null \
  && ok "a total other than the one shown is refused (409)"
R=$(expect 201 POST /api/orders "$CUSTOMER" "$NEW_ORDER,\"expectedTotalMinor\":$TOTAL}")
CARD_ORDER=$(jq -r .id <<<"$R")
check "the order has the quoted total ($TOTAL tiyn)" ".totalMinor == $TOTAL" "$R"
check "one-line address built from the structured one; card paid (demo)" \
  '.dropoffAddress == "Mangilik El 20" and .address.apartment == "7" and .paymentStatus == "PAID"' "$R"
check "staff see phone but no apartment" '.contactPhone == "+77010000002" and .address == null' "$(expect 200 GET "/api/orders/$CARD_ORDER" "$STAFF")"
check "an order in the old shape is a cash order" '.paymentMethod == "CASH" and .address == null' "$ORDER"
R=$(expect 200 POST "/api/orders/$CARD_ORDER/transitions" "$CUSTOMER" '{"to":"CANCELLED","reason":"smoke test"}')
check "cancelled card order is refunded (demo)" '.paymentStatus == "REFUNDED"' "$R"

step "13. Courier assignment: offers, decline, give back, admin reassign"
# Two couriers online right at / near the restaurant; offers go nearest first. READY starts offers
# with either DISPATCH_TRIGGER. Assumes no other courier is online nearby (true after a demo reset).
COURIER2=$(login courier2@damdi.kz)
C1=$(expect 200 GET /api/couriers/me "$COURIER" | jq -r .id); C2=$(expect 200 GET /api/couriers/me "$COURIER2" | jq -r .id)
RLAT=$(jq .lat <<<"$(expect 200 GET "/api/restaurants/$RESTAURANT_ID" "")"); RLNG=$(jq .lng <<<"$(expect 200 GET "/api/restaurants/$RESTAURANT_ID" "")")
for t in "$COURIER" "$COURIER2"; do expect 200 PATCH /api/couriers/me/availability "$t" '{"available":true}' >/dev/null; done
expect 204 PUT /api/couriers/me/location "$COURIER" "{\"lat\":$RLAT,\"lng\":$RLNG}" >/dev/null
expect 204 PUT /api/couriers/me/location "$COURIER2" "{\"lat\":$(jq -n "$RLAT + 0.01"),\"lng\":$RLNG}" >/dev/null
ok "two couriers online next to the restaurant"
ready_order() {   # places an order and moves it to READY; prints its id
  local id; id=$(expect 201 POST /api/orders "$CUSTOMER" "{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":$ITEMS,
    \"dropoffAddress\":\"Smoke dispatch, Turan 5\",\"dropoffLat\":51.1220,\"dropoffLng\":71.4400}" | jq -r .id)
  for s in ACCEPTED PREPARING READY; do expect 200 POST "/api/orders/$id/transitions" "$STAFF" "{\"to\":\"$s\"}" >/dev/null; done
  echo "$id"
}
offer_for() { expect 200 GET /api/deliveries/offers "$1" | jq -r --arg o "$2" '.[] | select(.orderId == $o) | .offerId'; }
D_ORDER=$(ready_order)
OFFER=$(offer_for "$COURIER" "$D_ORDER")
[[ -n $OFFER ]] && ok "the nearest courier gets the offer" || fail "no offer for the nearest courier"
check "the offer has a countdown and the cash to collect" '.[0].secondsLeft > 0 and .[0].cashToCollectMinor > 0' \
  "$(expect 200 GET /api/deliveries/offers "$COURIER")"
expect 403 GET /api/deliveries/offers "$CUSTOMER" >/dev/null && ok "customers have no offers (403)"
expect 204 POST "/api/deliveries/offers/$OFFER/decline" "$COURIER" >/dev/null && ok "first courier declines"
expect 409 POST "/api/deliveries/offers/$OFFER/accept" "$COURIER" >/dev/null && ok "a declined offer cannot be accepted (409)"
OFFER2=$(offer_for "$COURIER2" "$D_ORDER")
[[ -n $OFFER2 ]] && ok "the offer moved on to the next courier at once" || fail "no offer for the second courier"
expect 404 POST "/api/deliveries/offers/$OFFER2/accept" "$COURIER" >/dev/null && ok "someone else's offer is not found (404)"
expect 204 POST "/api/deliveries/offers/$OFFER2/decline" "$COURIER2" >/dev/null
R=$(expect 200 GET /api/admin/deliveries/alerts "$ADMIN")
check "nobody left: the admin sees an alert" "any(.orderId == \"$D_ORDER\" and .offersMade == 2)" "$R"
expect 403 GET /api/admin/deliveries/alerts "$COURIER" >/dev/null && ok "couriers cannot see alerts (403)"
R=$(expect 200 POST "/api/admin/deliveries/$D_ORDER/assign" "$ADMIN" "{\"courierId\":\"$C1\",\"reason\":\"smoke test\"}")
check "admin gives the order to a courier" ".courierId == \"$C1\"" "$R"
check "order-service agrees" ".courierId == \"$C1\"" "$(expect 200 GET "/api/orders/$D_ORDER" "$ADMIN")"
R=$(expect 200 GET "/api/admin/audit?action=ORDER_COURIER_REASSIGNED&targetId=$D_ORDER" "$ADMIN")
check "the reassignment is in the audit log, with the reason" '.content | length == 1 and .[0].details.reason == "smoke test"' "$R"
expect 204 POST "/api/deliveries/$D_ORDER/give-back" "$COURIER" '{"reason":"smoke test"}' >/dev/null && ok "courier gives it back before pickup"
check "the order has no courier again" '.courierId == null' "$(expect 200 GET "/api/orders/$D_ORDER" "$ADMIN")"
expect 404 POST "/api/deliveries/$D_ORDER/give-back" "$COURIER" '{}' >/dev/null && ok "giving back twice -> 404"
R=$(expect 200 GET "/api/admin/deliveries/$D_ORDER" "$ADMIN")
check "admin sees both offers and the courier history" \
  '[.offers[].status] == ["DECLINED","DECLINED"] and [.couriers[].releaseReason] == ["GIVEN_BACK"]' "$R"
expect 200 POST "/api/admin/orders/$D_ORDER/force-status" "$ADMIN" '{"status":"CANCELLED","reason":"smoke test"}' >/dev/null
# order-service tells courier-service after its commit: allow it a moment
for _ in 1 2 3 4 5; do [[ $(expect 200 GET "/api/admin/deliveries/$D_ORDER" "$ADMIN" | jq -r .status) == CLOSED ]] && break; sleep 1; done
check "cancelling closes the offering" '.status == "CLOSED"' "$(expect 200 GET "/api/admin/deliveries/$D_ORDER" "$ADMIN")"
A_ORDER=$(ready_order)
OFFER=$(offer_for "$COURIER" "$A_ORDER")
R=$(expect 200 POST "/api/deliveries/offers/$OFFER/accept" "$COURIER")
check "the courier accepts a new offer and gets the order" ".courierId == \"$C1\"" "$R"
expect 409 POST "/api/deliveries/$A_ORDER/claim" "$COURIER2" >/dev/null && ok "nobody else can take it from the list (409)"
expect 200 POST "/api/admin/orders/$A_ORDER/force-status" "$ADMIN" '{"status":"CANCELLED","reason":"smoke test"}' >/dev/null
for t in "$COURIER" "$COURIER2"; do expect 200 PATCH /api/couriers/me/availability "$t" '{"available":false}' >/dev/null; done
ok "clean up: orders cancelled, couriers offline"

step "14. Kitchen dashboard: today's numbers"
TODAY="/api/orders/restaurant/$RESTAURANT_ID/today"
BEFORE=$(expect 200 GET "$TODAY" "$STAFF")
check "staff get today's numbers, without any money field" \
  '(.byHour | length == 24) and ([paths | map(tostring) | join(".") | test("(?i)minor|total|revenue|price")] | any | not)' "$BEFORE"
K_ORDER=$(expect 201 POST /api/orders "$CUSTOMER" "{\"restaurantId\":\"$RESTAURANT_ID\",\"items\":$ITEMS,
  \"dropoffAddress\":\"Smoke kitchen, Turan 5\",\"dropoffLat\":51.1220,\"dropoffLng\":71.4400}" | jq -r .id)
R=$(expect 200 GET "$TODAY" "$STAFF")
check "a new order counts today and waits in New" \
  ".ordersToday == $(jq '.ordersToday + 1' <<<"$BEFORE") and .inQueue.CREATED == $(jq '.inQueue.CREATED + 1' <<<"$BEFORE")" "$R"
for st in ACCEPTED PREPARING READY; do expect 200 POST "/api/orders/$K_ORDER/transitions" "$STAFF" "{\"to\":\"$st\"}" >/dev/null; done
R=$(expect 200 GET "$TODAY" "$STAFF")
check "once ready it counts as ready today, with a preparation time" \
  ".readyToday == $(jq '.readyToday + 1' <<<"$BEFORE") and .avgPrepMinutes != null and .onTimePercent != null" "$R"
check "the owner sees the same numbers" ".ordersToday == $(jq .ordersToday <<<"$R")" "$(expect 200 GET "$TODAY" "$OWNER")"
expect 403 GET "$TODAY" "$OTHER_STAFF" >/dev/null && ok "staff of another restaurant: 403"
expect 403 GET "$TODAY" "$CUSTOMER" >/dev/null && ok "customers: 403"
expect 200 POST "/api/orders/$K_ORDER/transitions" "$STAFF" '{"to":"CANCELLED","reason":"smoke test"}' >/dev/null && ok "clean up: order cancelled"

step "15. Partner requests: public form, honeypot, admin inbox"
P_NAME="Smoke Bakery $RUN_ID"
expect 202 POST /api/partner-requests "" "{\"name\":\"Aigerim\",\"restaurantName\":\"$P_NAME\",
  \"contact\":\"+7 701 555 0101\",\"message\":\"smoke test\",\"website\":\"\"}" >/dev/null && ok "sent without logging in (202)"
expect 202 POST /api/partner-requests "" "{\"name\":\"Bot\",\"restaurantName\":\"$P_NAME bot\",
  \"contact\":\"bot@example.com\",\"website\":\"http://spam.example\"}" >/dev/null && ok "honeypot filled: same answer (202)"
R=$(expect 400 POST /api/partner-requests "" '{"name":"A","restaurantName":"B","contact":"call me"}')
check "invalid fields -> 400 with one message per field" '[.errors[].field] | sort == ["contact","name","restaurantName"]' "$R"
expect 401 GET /api/admin/partner-requests "" >/dev/null && ok "inbox needs a login (401)"
expect 403 GET /api/admin/partner-requests "$CUSTOMER" >/dev/null && ok "inbox is admin only (403)"
R=$(expect 200 GET "/api/admin/partner-requests?status=NEW&size=100" "$ADMIN")
check "the request is in the inbox as NEW, with counts per status" \
  "(.requests.content | map(select(.restaurantName == \"$P_NAME\")) | length == 1) and .counts.NEW >= 1" "$R"
check "the honeypot request was not stored" \
  "[.requests.content[] | select(.restaurantName == \"$P_NAME bot\")] | length == 0" "$R"
P_ID=$(jq -r --arg n "$P_NAME" '.requests.content[] | select(.restaurantName == $n) | .id' <<<"$R")
check "phone recognised as such" '.contactKind == "PHONE"' "$(expect 200 GET "/api/admin/partner-requests/$P_ID" "$ADMIN")"
R=$(expect 200 PATCH "/api/admin/partner-requests/$P_ID" "$ADMIN" '{"status":"CONTACTED","note":"smoke test"}')
check "admin marks it contacted, with a note" '.status == "CONTACTED" and .note == "smoke test" and .handledByName != null' "$R"
expect 400 PATCH "/api/admin/partner-requests/$P_ID" "$ADMIN" '{"status":"CREATED"}' >/dev/null \
  && ok "CREATED without the new restaurant's id -> 400"
R=$(expect 200 GET "/api/admin/audit?action=PARTNER_REQUEST_STATUS_CHANGED&targetId=$P_ID" "$ADMIN")
check "the status change is in the audit log (no personal data)" \
  '.content | length == 1 and .[0].details == {"from":"NEW","to":"CONTACTED"}' "$R"
expect 200 PATCH "/api/admin/partner-requests/$P_ID" "$ADMIN" '{"status":"REJECTED"}' >/dev/null && ok "clean up: rejected"

step "16. Support chat: bot answers, hands over, operator replies"
expect 401 GET /api/support/conversation "" >/dev/null && ok "chat needs a login (401)"
expect 403 GET /api/support/conversation "$STAFF" >/dev/null && ok "chat is for customers (403 for staff)"
expect 403 GET /api/admin/support "$CUSTOMER" >/dev/null && ok "support inbox is admin only (403)"
# one conversation per customer, kept between runs: give it back to the bot first
S_ID=$(expect 200 GET /api/support/conversation "$CUSTOMER" | jq -r '.id // empty')
[[ -n $S_ID ]] && expect 200 POST "/api/admin/support/$S_ID/hand-back" "$ADMIN" >/dev/null
R=$(expect 200 POST /api/support/messages "$CUSTOMER" "{\"text\":\"Where is my order? ($RUN_ID)\"}")
check "the assistant answers about the latest order" \
  '.status == "BOT" and .messages[-1].author == "BOT" and (.messages[-1].text | test("#[0-9A-F]{8}"))' "$R"
S_ID=$(jq -r .id <<<"$R")
expect 400 POST /api/support/messages "$CUSTOMER" '{"text":"  "}' >/dev/null && ok "empty message -> 400"
expect 400 POST /api/support/messages "$CUSTOMER" "{\"text\":\"$(printf 'x%.0s' {1..1001})\"}" >/dev/null \
  && ok "message over 1000 characters -> 400"
R=$(expect 200 POST /api/support/messages "$CUSTOMER" '{"text":"Can I talk to an operator?"}')
check "asking for a person hands over to an operator" '.status == "NEEDS_HUMAN" and .messages[-1].author == "BOT"' "$R"
check "the inbox shows it as waiting" ".waiting >= 1" "$(expect 200 GET /api/admin/support/waiting "$ADMIN")"
R=$(expect 200 GET "/api/admin/support?status=NEEDS_HUMAN&size=100" "$ADMIN")
check "listed under 'needs operator'" "[.conversations.content[] | select(.id == \"$S_ID\" and .waiting)] | length == 1" "$R"
R=$(expect 200 POST "/api/admin/support/$S_ID/messages" "$ADMIN" '{"text":"Hi, Platform Admin here. Checking now."}')
check "the operator replies; the chat is now with a human" '.status == "HUMAN" and .waiting == false and .messages[-1].authorName == "Platform Admin"' "$R"
R=$(expect 200 GET /api/support/conversation "$CUSTOMER")
check "the customer sees the reply, signed 'Operator'" '.messages[-1].author == "ADMIN" and .messages[-1].authorName == "Operator"' "$R"
R=$(expect 200 POST /api/support/messages "$CUSTOMER" '{"text":"Thank you!"}')
check "while an operator is on it the bot stays silent" '.status == "HUMAN" and .messages[-1].author == "CUSTOMER"' "$R"
R=$(expect 200 POST "/api/admin/support/$S_ID/hand-back" "$ADMIN")
check "handed back to the bot" '.status == "BOT"' "$R"

printf '\n\033[32mAll %d checks passed.\033[0m Logs: grep %s across services.\n' "$pass" "$RUN_ID"
