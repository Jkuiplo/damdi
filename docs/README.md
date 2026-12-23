# Running Dämdi locally

## Руководства для команды

| Тема | Читать в репозитории | Переслать |
|---|---|---|
| Бизнес-логика, роли и путь заказа | [Markdown](BUSINESS_LOGIC_RU.md) | [PDF · 6 страниц](BUSINESS_LOGIC_RU.pdf) |
| Инфраструктура AWS, деплой и мониторинг | [Markdown](CLOUD_INFRASTRUCTURE_RU.md) | [PDF · 9 страниц](CLOUD_INFRASTRUCTURE_RU.pdf) |
| Общий обзор проекта | [Markdown](TEAM_GUIDE_RU.md) | [PDF · 12 страниц](TEAM_GUIDE_RU.pdf) |

## Requirements
Docker with Compose v2. Nothing else for running the app. For development:
Java 21, Node 24+, `jq` (smoke test). courier-service tests start a PostgreSQL container
(Testcontainers), so Docker must be running for them.

## Start
```bash
cd deploy/compose
cp .env.example .env          # git-ignored; the example holds local-only demo values
docker compose up -d --build  # first build takes a few minutes (Maven + npm downloads)
docker compose ps             # wait until everything is (healthy); minio-init exits with 0
```
Open **http://localhost:8080**. If port 8080 is taken, set `GATEWAY_HOST_PORT` in `.env`.

Stop: `docker compose down`. Back to the demo data (deletes orders, users, photos; keeps the
containers): `./scripts/reset-demo.sh` from the repo root, ~30 s. It refuses to run unless the
profile is `dev`. Delete everything including volumes: `docker compose down -v`.

## Demo accounts (dev seed, password `demo1234`)
| Email | Role | Sees |
|---|---|---|
| customer@damdi.kz | Customer | restaurants, cart, checkout, live tracking, history |
| customer2@damdi.kz | Customer (Bauyrzhan) | a second customer, for "cannot see others' orders" |
| staff@damdi.kz | Restaurant staff (Tandyr & Co) | live order queue with new-order alert, *Today* (orders, preparation time), *Stop list* (sold out), no money |
| staff2@damdi.kz | Restaurant staff (Plov Republic) | — |
| owner@damdi.kz | Restaurant owner (Tandyr & Co) | analytics, *Restaurant* (pause, details, opening hours), *Menu* |
| owner2@damdi.kz | Restaurant owner (Plov Republic) | — |
| courier@damdi.kz | Courier (Timur) | offers (accept / decline), available/assigned orders, map, photo, *Can't deliver this order* |
| courier2@damdi.kz | Courier (Asel) | used by the dispatch E2E test |
| courier3@damdi.kz | Courier (Yerlan) | used by the browser E2E test |
| admin@damdi.kz | Admin | everything, incl. *Users* (edit, block, reset password), *Support* (customer chats), *Requests* (partner requests) and *Audit log* |
| blocked@damdi.kz | Customer, **blocked** | login says the account is blocked |
| newstaff@damdi.kz | Staff (Tandyr & Co), **temporary password** | after login only *Set a new password* |

Every role except admin exists twice (A and B), so tenant isolation can be tried by hand.
Everyone can edit their name, phone and password under *Account* (their name, top right).
The login page has one-click buttons for the first account of each role. The seed also contains 5 Astana restaurants
with menus, CC0 demo pictures (`deploy/compose/seed-images/CREDITS.md`; some dishes keep the
letter placeholder on purpose), phones and opening hours (Green Bowl is **paused**, Sakura Roll is closed on Mondays,
Burger Lab is open until 03:00; Tandyr & Co and Plov Republic are always open, because the
automated tests order there at any hour) and ~30 days of past orders, so the charts are not empty. Seed data is loaded
**only with the `dev` profile** (`SPRING_PROFILES_ACTIVE=dev`).

## Demo script (about 5 minutes)
1. **Customer** (phone-sized window): open http://localhost:8080 (landing page), *Order now* or log
   in, pick *Tandyr & Co*, tap a dish for its details (nutrition, rating; *Back* closes it), add items, open the cart, *Use my location* or tap the map (street and
   building fill themselves in; the last order's address is offered first), add apartment/floor if
   you like, pick *Cash* or *Card (demo)*. Items, delivery fee and total come from the server.
   *Continue* → check the summary → *Confirm order*. The tracking page opens and shows the payment. Try a point more than
   15 km away: the cart warns and the server refuses the order.
2. **Staff** (another browser profile or private window): click *Sound on* once (browsers need a
   click before playing sound). The new order chimes, the tab title flashes and it shows *NEW*
   until accepted (the chime repeats every 20 s). Accept → Start cooking → Mark ready. The
   customer timeline updates within ~3 s. The tiles on top and *Today* show orders today,
   average preparation time (Accept → Ready) today and over 7 days, on time %, late orders.
3. **Courier**: start the simulator, which plays a courier phone through the public API:
   ```bash
   node scripts/courier-sim/sim.ts            # accepts the offer (or takes the order), drives the real road route
   ```
   Once cooking starts the order is **offered** to the nearest online courier (45 s to accept,
   then the next one). The customer map shows the courier moving along the route with ETA and distance.
   (Or log in as courier in the UI: *Go online*; the offer card counts down → *Accept* or
   *Decline*; or *Take order* from the list; *I picked up the order*. Before pickup,
   *Can't deliver this order* gives it back to the next courier.)
4. At the door the simulator uploads a photo; the storage event triggers the verifier,
   and the order becomes **Delivered** about a second later. In the UI, use *Take delivery photo*.
   The customer's order page now asks *How was the food?*: stars per dish. Unrated deliveries are
   also asked about at the top of the restaurant list and marked in *My orders*.
5. **Admin**: dashboard (live pipeline, courier map, platform KPIs), *Orders* → click any order
   → audit trail and *Override status* (reason required). Users / couriers / restaurants management.
   If every courier declines an order (try it with the courier UI), *Orders* shows a banner
   "needs a courier"; click it → *Courier*: who was asked and what they said → *Assign courier*
   (also works for an order on the way). The change is in the *Audit log*.
   *Requests*: "add your restaurant" requests (the seed has three). Send one yourself from the
   landing page footer (*Contact us / Add your restaurant*, logged out), then *Requests* → open it
   → *Create restaurant*: the form is prefilled; after saving, the request says *Restaurant
   created* with a link.
   *Support*: customer chats, waiting ones first (the seed has one from customer2 asking for a
   refund). As **customer**, press the round chat button (bottom right): ask "Where is my order?"
   (the assistant answers from your latest order), then "operator". As admin, answer it; the
   customer sees "Operator", and the bot stays silent until *Hand back to the bot*.
   Locally the assistant is the offline `demo` one. For real Gemini answers put
   `SUPPORT_ASSISTANT=gemini` and `GEMINI_API_KEY=…` in `deploy/compose/.env` and run
   `docker compose -f deploy/compose/docker-compose.yml up -d order-service`.
6. **Owner**: revenue, orders, average order, top items, 7/30/90 days; every chart has a table view.
   *Restaurant*: pause orders (the customer's page says so at once), details, opening hours.
   *Menu*: each dish shows its rating ("New" below 3 ratings). *Edit* a dish: nutrition per portion.
   *Menu*: change a price; an order placed before keeps its old price. *Edit* a dish → *Add
   picture*: the customer's menu shows it at once. *Restaurant* → *Picture* for the card.
7. **Staff**: *Stop list* → mark a dish sold out; the customer cannot add it any more.

Simulator options: `--order <id>` (only that order), `--no-accept` (ignore offers), `--no-claim`, `--no-pickup`, `--no-photo`
(leave those steps to a human in the UI), `--speed 40` (km/h), `--interval 3` (s),
`--email courier2@damdi.kz`, `--base http://host:port`.

## On a phone (same Wi-Fi)
Phones only share their location with **HTTPS** pages (`localhost` is the one exception, and on
a phone that is the phone itself). Plain `http://192.168.x.x:8080` works for everything except
*Use my location* and the courier GPS, and the app says so. To get HTTPS:
```bash
./scripts/dev-https.sh          # prints the https://<your-LAN-IP>:8443 address to open
```
- Without `mkcert` it makes a self-signed certificate: the phone warns once, tap
  *Advanced → Proceed*. Then location works (checked in Chromium; Safari behaves the same way
  after *Visit website*).
- With [mkcert](https://github.com/FiloSottile/mkcert) installed, the certificate is trusted on
  this computer, and on the phone after installing mkcert's root CA (`mkcert -CAROOT` shows it).
- Allow port 8443 (and 8080) in your firewall if the phone cannot connect.
- Photo uploads also work from the phone: presigned URLs are relative and go through the gateway.
- Turn HTTPS off: delete `deploy/compose/certs/{damdi.crt,damdi.key,https.conf}` and restart the gateway.

## Smoke test
```bash
./scripts/smoke-test.sh                       # BASE_URL=... to point elsewhere
```
114 checks through the gateway: login for every role, order → kitchen → courier → photo →
DELIVERED, plus the important "must NOT work" cases (wrong role, other restaurant, money hidden
from staff, `/internal` not exposed, illegal status jump, address too far away). Against the
local HTTPS listener: `BASE_URL=https://localhost:8443` (curl must accept the certificate, e.g.
`echo insecure > ~/.curlrc` for a self-signed one). Every request carries an
`X-Request-Id` starting with `smoke-<timestamp>`, so you can find the run in the logs:
`docker compose logs | grep smoke-<timestamp>` (the script prints the id at the end).

## Tests
```bash
./scripts/test-all.sh            # all unit suites, ~40 s
./scripts/test-all.sh --e2e      # + smoke test and Playwright against the running stack
```
| Suite | Tests | What |
|---|---|---|
| order-service | 276 | role matrix (every endpoint × every caller, incl. temporary-password tokens), who may see an order, status graph, cancel at every status × every caller, login lock, password change/reset, block, token version, audit entries, dish ratings (who, when, once), checkout (quote = order, changed total → 409, old request shape, who sees the phone, payment status), give back / reassign rules, courier-service told after commit, kitchen "today" numbers (Astana day, prep time over midnight, no money), partner requests (validation, honeypot, per-IP limit, CREATED rules, audit), support chat (Gemini client against a fake server: retries, timeouts, bad answers; fallback to an operator; bot silent with an operator; what the bot may see; rate limits) |
| restaurant-service | 72 | role matrix, owner/staff only for their own restaurant, opening hours (past midnight, closed days, time zone), partial update, audit entries (price old → new), token version, pictures (key checks, real file type, size, delete after commit, link reuse), nutrition kept when not sent, rating totals never go back |
| courier-service | 66 | role matrix (the mobile app's endpoints), who may watch a delivery, photo rules, profile sync from order-service; on a real PostgreSQL (Testcontainers): offer cascade, give back, reassign, cancel, and the races (parallel expiry jobs, accept vs claim, double assign) |
| photo-verifier, frontend | 5, 29 | mock verifier, helpers (opening hours, picture downscaling, ratings, address and payment text, new orders by id, phone-or-email, unread chat replies) |
| `scripts/smoke-test.sh` | 114 checks | the whole flow through the gateway with curl, plus blocked login, the audit logs, pausing a restaurant, picture upload and the private bucket, rating a delivered order, checkout (quote, changed total, structured address, card refund), courier assignment (offer, decline → next courier → admin alert, assign, give back, accept, audit), kitchen "today" numbers, partner requests (public form, honeypot, 400s, inbox, status, audit), support chat (bot answer, hand-over, operator reply, bot silent, hand back) |
| `e2e/` (Playwright) | 36 | A-vs-B isolation through the gateway; the main flow in three browsers; accounts: reset → set a new password, block, lockout, Account page; restaurants: price change vs. placed order, stop list, pause, hours, other owner, blocked owner; pictures: upload in the browser, signed links only, fake/oversized files, fallback; dishes: bottom sheet, nutrition, asked to rate, stars, "New" until 3 ratings; checkout: address fields, card, confirm sheet, price change caught, courier sees phone and cash to collect; dispatch: offer countdown, decline, admin banner and assign, give back, accept; kitchen: tiles, sound on, chime, banner, NEW badge; partner: landing form → inbox → prefilled restaurant; support: bot answer, hand-over, admin reply, unread dot, hand back |

Single suites: `cd services/order-service && ./mvnw test`, `cd frontend && npm test`, and so on.

**Playwright** (`e2e/`, needs the stack running):
```bash
cd e2e && npm ci
npm run install-browser                   # once: Playwright's own Chromium
npx playwright test                       # or CHROMIUM_PATH=/usr/bin/chromium npx playwright test
npx playwright show-report                # after a failure: screenshots and a trace
```
`BASE_URL` points it elsewhere (default `http://localhost:8080`). The tests leave the demo data
usable (the API test cancels its order; the accounts and restaurants tests work on throwaway
`e2e-*@test.damdi.kz` users and "E2E Kitchen" / "E2E Pictures" / "E2E Dishes" / "E2E Checkout" / "E2E Partner …" restaurants, blocked / deactivated at the end); `./scripts/reset-demo.sh` cleans up completely.

## Useful local URLs
| URL | What |
|---|---|
| http://localhost:8080 | the app (gateway) |
| http://localhost:8101/swagger-ui.html | restaurant-service API (dev only, direct port) |
| http://localhost:8102/swagger-ui.html | order-service API |
| http://localhost:8103/swagger-ui.html | courier-service API |
| http://localhost:9001 | MinIO console (`S3_ACCESS_KEY` / `S3_SECRET_KEY` from `.env`) |

Health and metrics stay on each container's management port 8081 (`/actuator/health/liveness`,
`/actuator/health/readiness`, `/actuator/prometheus`). They are not published and not routed
by the gateway.

## Configuration
See [Localization](../README.md#localization) for languages, translation providers, limits and the editor walkthrough.
Everything is an environment variable; `deploy/compose/.env.example` lists them all with comments.
The ones you are most likely to change:

| Variable | Default | Meaning |
|---|---|---|
| `JWT_SECRET` | demo value | HS256 key shared by the 3 services and the function, ≥ 32 bytes. **Change outside local.** |
| `SPRING_PROFILES_ACTIVE` | `dev` | `prod` = no seed data |
| `ROUTING_PROVIDER` | `osrm` | `osrm` or `2gis` (needs `TWOGIS_API_KEY`) |
| `OSRM_URL` | public demo server | for production, run your own OSRM or use 2GIS |
| `MAP_PROVIDER` / `MAP_TILE_URL` | OpenStreetMap | map tiles shown in the browser, changed without rebuilding |
| `VERIFIER_PROVIDER` | `mock` | photo check implementation (`mock` locally) |
| `DELIVERY_FEE_MINOR` | `50000` | 500 ₸ (amounts are stored in tiyn, 1 ₸ = 100 tiyn) |
| `MAX_DELIVERY_KM` | `15` | max straight-line km restaurant → drop-off (server + cart) |
| `CITY_NAME`, `MAP_CENTER_LNG/LAT` | Astana | city shown in the UI, where maps open |
| `GEOCODING_PROVIDER` | `nominatim` | address lookup for "use my location": `nominatim` or `2gis` |
| `S3_PUBLIC_ENDPOINT` | empty | empty = photo and picture URLs via the gateway; in the cloud the storage URL |
| `S3_BUCKET_IMAGES` | `catalog-images` | private bucket for restaurant and dish pictures (restaurant-service) |
| `IMAGE_MAX_BYTES` | `5242880` | largest picture an owner may upload (5 MB; also the gateway's limit for that bucket) |
| `LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES` | `5`, `15` | wrong passwords in a row before an account is locked, and for how long |
| `PLATFORM_TIMEZONE` | `Asia/Almaty` | the city's zone for opening hours (restaurant-service, and the app shows times in it) |
| `ANALYTICS_TIMEZONE` | `Asia/Almaty` | which "day" a chart bar means (the IANA zone for all of Kazakhstan, Astana included) |
| `*_HOST_PORT` | 8080, 8443, 8101–8103, 5432, 9000, 9001 | host ports, if something else uses them |

## Troubleshooting
- **Port already allocated**: change the matching `*_HOST_PORT` in `.env`.
- **A route is drawn dashed**: the routing provider was unreachable, so the app fell back to a
  straight line and marks it `approximate`. The public OSRM demo server is rate-limited.
- **Map is grey**: the browser cannot reach the tile server (offline?). Everything else works.
- **"Use my location" says it needs HTTPS**: see *On a phone* above.
- **Address is not filled in**: the public Nominatim server is rate-limited (≈1 request/s) or
  unreachable; type the address, the order still works.
- **Seed data changed (e.g. new demo accounts)**: seeds only insert missing rows, so rebuild
  and reset once: `docker compose up -d --build && ./scripts/reset-demo.sh`.
- **Photo stays "checking"**: `docker compose logs photo-verifier minio`. MinIO queues events
  on disk (`minio-queue` volume) and retries when the verifier is back.

### Localization checks

The regular Playwright suite covers language selection, profile persistence, owner and admin
editor geometry, a manual dish translation, cart, kitchen tickets and tracking. Use the default
demo languages and a disposable local stack. Check the provider modes separately after the initial
demo queue has drained. Each command recreates only restaurant-service. Run from the repository
root with Playwright's Chromium installed (or set `CHROMIUM_PATH`).

```bash
export TRANSLATION_PROVIDER=demo TRANSLATION_DEMO_FAIL=true
docker compose -f deploy/compose/docker-compose.yml up -d --no-deps --wait restaurant-service
(cd e2e && npx playwright test localization -g 'owner, admin')

export TRANSLATION_PROVIDER=none TRANSLATION_DEMO_FAIL=false
docker compose -f deploy/compose/docker-compose.yml up -d --no-deps --wait restaurant-service
(cd e2e && npx playwright test localization -g 'owner, admin')

unset TRANSLATION_PROVIDER TRANSLATION_DEMO_FAIL
docker compose -f deploy/compose/docker-compose.yml up -d --no-deps --wait restaurant-service
```

The failure case verifies a successful source save, a failed provider status with retry, and
customer fallback. Manual mode checks that automatic actions are hidden. For a low-memory
machine, run one spec file at a time to release Chromium contexts between suites.
