# Architecture

## Overview

```
                    browser / future mobile app
                               │  HTTPS (one origin)
                               ▼
                    ┌──────────────────────┐
                    │ gateway (nginx)      │  routes /api/** by path, adds X-Request-Id,
                    │ :8080 on the host    │  login rate limit, hides /internal & /actuator
                    └──┬─────┬──────┬───┬──┘
      /api/restaurants │     │      │   │ everything else
          ┌────────────┘     │      │   └──────────────┐
          ▼                  ▼      ▼                  ▼
 ┌─────────────────┐ ┌──────────────┐ ┌─────────────────┐ ┌──────────────┐
 │restaurant-service│ │order-service │ │courier-service  │ │frontend      │
 │restaurants, menus│ │auth, users,  │ │couriers, live   │ │static SPA    │
 │                  │◄┤orders, status│◄┤positions,       │ │(nginx)       │
 │                  │ │analytics,    │►│assignments,     │ └──────────────┘
 │                  │ │admin         │ │routes, photos   │
 └───────┬──────────┘ └──────┬───────┘ └───┬─────────┬───┘
         │                   │             │         │ presigned URLs
         ▼                   ▼             ▼         ▼
   ┌───────────────────── PostgreSQL ──────────┐  ┌─────────────── MinIO (S3 API) ─┐
   │ damdi_restaurant │ damdi_order │ damdi_courier│  │ raw-uploads   processed-data │
   └────────────────────────────────────────────┘  └──────┬──────────────────▲──────┘
                                                          │ "object created" │
                                                          ▼  webhook event   │ result JSON
                                                   ┌──────────────────────┐  │
                                                   │ photo-verifier       ├──┘
                                                   │ (the "function")     ├──► courier-service /internal
                                                   └──────────────────────┘
```

Arrows between services are synchronous REST calls with a short-lived service token
(see [Auth](#auth)). The browser never calls a service directly, only the gateway.

## The three services

| Service | Owns (its own database) | Main jobs |
|---|---|---|
| **restaurant-service** | restaurants, menu categories, menu items | catalogue and search (public), menu editing (owner/admin), price lookup for order-service |
| **order-service** | users, orders, order items, status history | login/register, placing orders, the order status machine, kitchen queue, analytics, admin |
| **courier-service** | couriers, last known locations, assignments, delivery photos | courier availability, claiming orders, live position, routing, photo upload URLs and results |

Why this split: each service matches one team-sized part of the business and one part of
the UI. Orders are the core and the only place money is counted. Couriers change very often
(positions every few seconds) and must scale apart from the rest. Restaurants change rarely
and are read a lot, so that service is easy to cache.

### Data ownership, no cross-service joins
One Postgres server, **three databases with three different login roles**. A service cannot
read another's tables even by mistake (`REVOKE ALL ... FROM PUBLIC` in `postgres-init.sh`).
In the cloud this becomes three databases in one managed cluster, or three clusters, and
the code does not change.

Data that another service needs is **copied at the moment it matters**, not joined later:
- An order stores the restaurant name, address and coordinates, plus each item's name and
  **price at the time of ordering**. If the menu price changes tomorrow, old orders and
  revenue charts stay correct.
- An assignment (courier-service) stores the order's pickup/drop-off coordinates and the
  customer/restaurant ids, so tracking and access checks need no call to order-service.

### Calls between services
| Caller → callee | When | If the callee is down |
|---|---|---|
| order → restaurant `POST /internal/menu-items/lookup` | placing an order (prices, availability) | order is refused with 503; nothing saved |
| order → courier `POST /internal/couriers` | admin creates a courier user | user is not created (same transaction) |
| courier → order `POST /internal/orders/{id}/assign-courier` | courier claims an order | claim fails, courier can retry; idempotent |
| courier → order `GET /internal/orders/{id}` | before issuing a photo upload URL | upload URL refused, retry |
| courier → order `POST /internal/orders/{id}/status` (DELIVERED) | photo verified | the result is not saved and the call fails; storage re-sends the event until it works |
| order → courier `PUT /internal/dispatches/{id}` | after commit of PREPARING / READY / CANCELLED / admin override | logged and skipped (best effort): no offers for that order, it stays in the open list; the admin's "ready 5+ min, no courier" banner catches it |
| courier → order `POST /internal/orders/{id}/unassign-courier`, `/reassign-courier` | give back, admin reassign | the request fails, nothing changes (courier-service's transaction rolls back) |

All calls have connect/read timeouts and forward the `X-Request-Id`.

## Auth

**Simple JWT, HS256, one shared secret** (`JWT_SECRET`), as agreed before implementation.

- `POST /api/auth/login` (order-service) checks the BCrypt password and returns a token
  valid for 2 h. Claims: `sub` (user id), `role`, and `restaurantId` or `courierId` when
  the role needs one.
- **Every service validates the token itself** (Spring Security resource server with
  `NimbusJwtDecoder.withSecretKey`). No call to an auth service per request: fast, and
  services stay independent.
- Roles become Spring authorities (`ROLE_ADMIN`, ...). URL rules sit in each `SecurityConfig`.
  Row-level rules ("staff only for their own restaurant", "a customer only sees their own
  orders") sit in small plain classes (`OrderAccess`, `RestaurantAccess`, `DeliveryAccess`)
  with unit tests.
- **Service-to-service**: the caller signs a 60-second token with role `SERVICE`. `/internal/**`
  accepts only that role, and the gateway does not route `/internal/**` at all. The other way
  round holds too: a `SERVICE` token is refused (403) on every public `/api/**` endpoint, so
  a leaked service token cannot read orders or act as a user.

### Accounts: block, password change, temporary passwords, lockout
- **Token version.** `users.token_version` goes up when a user is blocked, changes their
  password, gets a password reset, or (staff, owner) is moved to another restaurant: tokens
  carry the restaurant, so the old ones must go. Tokens carry the version they were issued with (`ver`).
  order-service's `TokenVersionValidator` checks it, and `enabled`, on every request (one
  primary-key lookup), so in order-service the old tokens stop working **at once**. Tokens
  from before this existed have no `ver` and count as 0, so nobody was logged out by the upgrade.
- **restaurant-service** keeps a tiny copy: `user_token_versions (user_id, version)`, only for
  users whose version went up and only for the roles that can change something there (admin,
  owner, staff). order-service pushes it in the same request as the change
  (`PUT /internal/users/{id}/token-version`, `TokenRevocations`), after flushing its own write;
  restaurant-service refuses tokens whose `ver` is lower (`TokenVersionValidator`, one
  primary-key lookup). `GREATEST` on the stored value: a repeated or late call can never bring
  old tokens back. If restaurant-service does not answer, the block / password change fails
  with 503 and is rolled back, instead of half-applying (same rule as the courier sync). For
  `changePassword`, which keeps a counted wrong password on other errors (`noRollbackFor`),
  `rollbackFor = ServiceUnavailableException` makes this one error roll back.
- **courier-service** has nothing to check: blocking a courier deactivates the courier profile
  (internal call), so they cannot take orders or send positions; customers and couriers have
  no write access in restaurant-service. Since phase 2 a blocked user's old token stops
  working **everywhere at once**.
- **Temporary password.** An admin reset sets a random 12-character password (no 0/O/1/l/I),
  shown once, stored only as BCrypt, never logged. Logging in with it gives a token with
  `pwdChange: true`. Every service turns that claim into an extra authority, and the
  `SecurityConfig` rules refuse it everywhere except `GET /api/auth/me` and
  `POST /api/auth/password`. The app sends such a user straight to *Set a new password*.
  There the temporary password is not asked again (the user just typed it to get the token).
- **Lockout.** 5 wrong passwords in a row (`LOGIN_MAX_FAILURES`) lock the account for 15 min
  (`LOGIN_LOCK_MINUTES`); a wrong *current* password on "change password" counts too. The
  counter is one atomic `UPDATE`, so parallel guesses cannot slip past it, and it lives in the
  DB, so it works with several replicas. A locked account answers 429 even for the right
  password. An admin password reset lifts the lock. This reveals that the email exists, which
  registration ("email already registered") already does. The gateway's per-IP limit stays.
- **Blocked** users who type the right password get 403 "This account is blocked" (only someone
  who knows the password learns this); a wrong password still gets the generic 401.

## Audit log
`audit_log` in order-service: who (`actor_id`, `actor_role`, or `SYSTEM`), what (`action`),
about what (`target_type` USER/ORDER + `target_id`), when, and `details` (JSONB).

- **Written in the same transaction** as the change (`AuditService.record` is
  `Propagation.MANDATORY`): an entry exists exactly when the change was committed.
- **Append-only**: a trigger refuses `UPDATE` and `DELETE`, even for the service's own DB user.
- **No personal data in it**: ids, changed field *names*, statuses, and the admin's reason
  text. Names are looked up when the admin page is read, so the log never copies a phone or email.
- **What is logged**: admin user actions (created, edited, blocked/unblocked, password reset),
  own profile edits and password changes, automatic locks, order cancellations (anyone) and
  admin status overrides. Normal kitchen/courier steps are not: they are already in
  `order_status_history` and would drown the log.
- **restaurant-service has its own `audit_log`** (same columns plus `restaurant_id`, same
  trigger, same transaction rule) for restaurants and menus: created/edited (field names),
  activated/deactivated, paused/resumed, opening hours (before → after), categories, dishes
  (with their name, and old → new price on a price change), sold out / back in stock.
  Why not send the entries to order-service: either an entry is lost when order-service is
  down, or menu editing stops when it is down. Two logs, one admin page with a
  *Accounts & orders / Restaurants & menus* switch; actor names come from the users list.

## Restaurants: open or closed?
Three separate switches, each with one owner, so "why can't I order?" always has one answer:

| Field | Set by | Meaning |
|---|---|---|
| `active` | admin | on the platform at all; inactive restaurants are hidden from customers |
| `acceptingOrders` | owner, admin | the pause button: closed right now (kitchen overloaded, holiday) |
| `openingHours` | owner, admin | one time range per weekday, `opening_hours` table; a missing day = closed |

`openNow = active AND acceptingOrders AND within today's hours`, computed by restaurant-service
(`OpenStatus`, `WeeklySchedule`) in the city's time zone (`PLATFORM_TIMEZONE`). Every
restaurant response carries `openNow` and `opensAt` (the next opening when closed by the
hours). The lookup that order-service makes for every new order carries them too, so the
**server refuses orders** when closed ("Tandyr & Co is closed now. It opens at 10:00."); the
app's greyed-out cards and disabled buttons are only a convenience.

- A period that ends at or before it starts runs **past midnight**: Friday 18:00–02:00 is open
  until Saturday 02:00. 00:00–00:00 is the whole day.
- **No hours at all = always open.** Existing restaurants kept working after the upgrade, and
  the editor refuses a week with no open day (that would silently mean "always open"); to
  close for a while, the owner uses the pause.
- One range per day (no lunch break): enough for the MVP; a second range would be a second row
  per day.

### Menu changes and past orders
An order stores the **name and price of every line** when it is placed (`order_items`), and
analytics read only those. So editing a price, renaming or deleting a dish never changes a
placed order or past revenue (tested in `OrderServiceTest` and `e2e/tests/restaurants.spec.ts`).
That is why dishes can simply be deleted; a deleted dish still in someone's cart gives a clear
error ("no longer on the menu").

`PUT /api/restaurants/{id}`: optional fields that are **missing keep their value**, `""` clears
them, so an older client that does not send `phone` cannot wipe it.

### Why auth lives in order-service
The brief asks for exactly three services, so a separate identity service was not an option.
Users sit next to orders because order-service is the service that most needs "who is this
customer", and the admin's user management lives on the same screen family as order
management. The code is in its own `AuthService`/`AuthController`/`User` classes, so it can be
moved into its own service later without touching the other two. They only ever see the JWT.

### Known trade-offs (fine for phase 1, listed on purpose)
- **Shared secret.** Any service holding it could mint tokens. Upgrade path: RS256 with the
  private key only in the auth part, and services verifying through a public JWKS URL (a
  config change in Spring, not a rewrite).
- **No refresh token, no server-side logout.** Tokens simply expire after 2 h. Blocking a
  user or changing a password ends their tokens at once in order-service and restaurant-service
  (token version); see *Accounts* above.
- **Token in `localStorage`.** Simple and works the same for the future mobile app. The risk
  is XSS reading it. Mitigations: React escapes output, no third-party scripts, and the
  gateway sets `X-Content-Type-Options`. A cookie (HttpOnly + SameSite) would be the next
  step for the web app.
- **Login brute force**: 30 attempts per minute per IP at the gateway, and 5 wrong passwords
  per account (see *Accounts* above). Wrong email and wrong password give the same answer and
  take the same time.

## Dish details and ratings
- **Nutrition** (weight, kcal, protein, fat, carbs per portion, whole numbers, all optional) is
  menu data: columns on `menu_items` in restaurant-service (V4), edited by the owner in the dish
  dialog, shown in the dish's bottom sheet (`?dish=<id>` in the URL, so *Back* closes it).
  Not sending `nutrition` on update keeps it, like `imageUrl`.
- **Ratings** (1-5 stars per dish per order) live in **order-service** (`dish_ratings`, V3),
  because a rating belongs to a delivered order: only that order's customer, only once it is
  DELIVERED, for 14 days (`RatingService.WINDOW`), once per dish (primary key), final.
  Someone else's order answers 404, as elsewhere.
- **Totals on the menu:** after saving, order-service recalculates the dish's count and average
  from its own table and sends them to restaurant-service
  (`PUT /internal/menu-items/{id}/rating`). Totals, not "+1", so a repeated call changes nothing;
  a total with a smaller count than the stored one is ignored (ratings are never deleted, so the
  count only grows). If restaurant-service does not answer, the rating fails with 503 and rolls
  back, like the other syncs. Trade-off: two ratings of the same dish in the same instant may each
  send a total that misses the other one; the next rating of that dish corrects it.
- **Why the totals are copied:** the public menu is read far more often than dishes are rated, so
  it stays one call to one service; restaurant-service never asks order-service on a read.
- **Shown from 3 ratings:** `RatingDto.of` sends `average: null` below 3 ratings ("New"), so
  one early rating cannot make a dish look like 1.0, and every client shows the same.
- **Asking:** the order page once delivered; unrated deliveries are marked in *My orders* and
  asked about in a card at the top of the restaurant list (*Not now* is remembered per order in
  the browser). A card, not a pop-up: it never blocks the page.
- **Seed:** order-service rates 6 of 7 seeded deliveries (deterministic stars), and
  restaurant-service's seed holds the same totals. The smoke test checks that a new rating
  raises the menu's count by exactly one.

## Checkout (phase 4)
- **Address:** street and building (required) plus apartment, entrance, floor, intercom
  (optional) are columns on `orders` (V4). `dropoff_address` stays the one line everyone reads
  (courier app, kitchen, admin); with a structured address the server builds it as "street
  building", so old clients and screens keep working. The map pin still gives the coordinates;
  reverse geocoding fills street and building, and the last order's address is offered first.
- **Phone:** sent at checkout, else the profile phone. The customer, admins and the assigned
  courier on an active delivery can see the phone and apartment details. The order's kitchen
  staff can also call the customer from creation through READY. Apartment details stay hidden
  from the kitchen.
- **Checkout retries:** the client generates a UUID per checkout and sends it as
  `Idempotency-Key`. The service serializes retries on the customer's row and compares the
  payload digest before pricing. The same request returns the original order. A different
  payload with the same key returns 409.
- **Payment:** `CASH` or `CARD` (demo: no card fields at all, nothing stored or charged). There is
  no payment-status column: `Order.paymentStatus()` derives it from method and order status
  (cash → pay on delivery → paid when delivered; card → paid → refunded when cancelled), so it
  cannot disagree with the order. The courier screen says "Collect N ₸ cash" or "Paid by card".
- **Fee and total before confirming:** `POST /api/orders/quote` prices the cart with the same
  code as placing the order (`OrderService.price`: server prices, flat `DELIVERY_FEE_MINOR`,
  open/paused and distance checks). The checkout shows it, then a confirm sheet with the total
  on the button; the order is sent with `expectedTotalMinor`. If a price changed in between, the
  server answers 409 and the app shows the new total to confirm again, so nobody pays a total
  they did not see.

## Courier assignment (phase 5)
Two ways to get a courier, side by side: a courier **takes an order from the list** (unchanged,
also for the mobile app), or the order is **offered** to the nearest free courier, who has
`DISPATCH_OFFER_SECONDS` (45) to accept; no answer or "decline" → the next nearest.

- **When offers start:** `DISPATCH_TRIGGER=PREPARING` (default, the courier rides while the
  kitchen cooks) or `READY`. An order nobody accepted while cooking gets one more round when it
  becomes READY (only couriers who have not already said no).
- **Who is asked:** active, online, position younger than `DISPATCH_LOCATION_MAX_AGE` (2 min),
  no delivery in progress, no other open offer, and not someone who declined, let it run out or
  gave this order back. Nearest first, straight-line distance (good enough to rank, and free).
- **Nobody left:** the dispatch is `NOBODY_ACCEPTED`. The order stays in the open list and the
  scheduler resumes offers when a previously busy or newly online courier becomes eligible.
  Foreground offer polling refreshes the courier's presence. After about 20 minutes without it,
  the courier goes offline unless a delivery is in progress. The admin sees an Orders badge
  and can assign a courier from the banner. The banner also lists
  READY orders without a courier for 5+ minutes (from order-service), which catches orders never
  offered at all (nobody online, or courier-service was down when order-service told it).
- **Give back** (before pickup): order-service clears the courier (only that courier, only
  ACCEPTED/PREPARING/READY), the assignment is released, the next courier is asked.
- **Admin reassign** (any active order, also on the way): order-service sets the courier and
  writes `ORDER_COURIER_REASSIGNED` to the audit log (from, to, reason).

**Data (courier DB, V2).** `dispatches`: one row per order that is being or was offered, with a
copy of what an offer shows (restaurant, addresses, coordinates, cash), so offering never calls
order-service. `offers`: one row per question asked (`PENDING` → `ACCEPTED` / `DECLINED` /
`EXPIRED` / `WITHDRAWN`, `expires_at`). `assignments` keep history now: `released_at` +
`release_reason` (`GIVEN_BACK`, `REASSIGNED`, `CANCELLED`) and `finished_at` (delivered).

**Safe with several replicas.** No in-memory timers, no leader election, no extra library:
- Every change for an order (accept, decline, claim, give back, reassign, cancel, the job)
  first locks that order's `dispatches` row (`SELECT … FOR UPDATE`). So per order, everything
  happens one after the other, whichever replica it lands on.
- The expiry job (`DispatchJob`, every `DISPATCH_TICK`, on every replica) picks orders whose
  offer ran out with `FOR UPDATE SKIP LOCKED`: two replicas never take the same order, nobody
  waits. One order per transaction, so two replicas never hold half-finished offers that block
  each other.
- Accept is one conditional `UPDATE offers … WHERE status = 'PENDING' AND expires_at > now`:
  a tap one second late gets 409, never the order.
- Hard limits in the database, in case code is ever wrong: partial unique indexes allow one
  `PENDING` offer per order and per courier, and one current assignment per order
  (`released_at IS NULL`). order-service's assign is conditional too (no courier yet, or the
  same one). Two couriers can never both get an order; the second gets 409.
- order-service tells courier-service **after its commit**, so an offer never exists for a
  status change that rolled back. Lost messages are covered by the admin banner (above).

Tested against a real PostgreSQL with Testcontainers (`DispatchIntegrationTest`): the cascade
(decline → run out → next → nobody), give back, reassign, cancel, and the races (three job runs
at once handle each order once; accept vs claim at the same moment has one winner; even if
order-service said yes twice, the database keeps one courier).

## Support chat (phase 8)
Customers have a chat button on every page; admins answer under *Support*. In order-service
(`support` package, V6: `support_conversations`, one per customer, and `support_messages`).
No new role: admins are the operators.

- **Who answers:** while the conversation is `BOT`, the assistant answers each message. It hands
  over (`NEEDS_HUMAN`) when the customer asks for a person or when it can't help (refunds,
  complaints, anything not in its facts). When an admin replies, the conversation becomes `HUMAN`
  and the bot stays silent until the admin presses *Hand back to the bot*.
- **The assistant** is an interface with two implementations, chosen by `SUPPORT_ASSISTANT`:
  `gemini` (Google Gemini, REST `generateContent`, the answer requested as JSON
  `{reply, needsHuman}`) and `demo` (offline keyword rules; the local default, so the demo and the
  tests need no key or internet).
- **Synchronous, but no connection held:** the customer's message is saved in its own short
  transaction, the provider is called with **no transaction open**, then the answer is saved in a
  second one. If an operator took over meanwhile, the bot's answer is dropped. Writes lock the
  conversation row (`SELECT … FOR UPDATE`), so the customer, the bot and an admin take turns.
- **Failures:** 8 s per try, at most 2 retries (1 s, 2 s backoff) only for timeouts, 429 and 5xx,
  everything within 20 s. 400/401/403 are not retried. A blocked, empty or malformed answer counts
  as a failure. On failure the customer gets "Thanks for your message. An operator will reply here
  soon." and the chat goes to `NEEDS_HUMAN`. Provider errors are never shown, and only the kind
  (`HTTP_503`, `TIMEOUT_OR_NETWORK`, `MALFORMED_ANSWER`, …) is logged.
- **What Google receives:** the system rules (`SupportPrompt`), the last 10 messages of this
  conversation, and a summary of this customer's own orders from the last 30 days (at most 5):
  short id, restaurant name, status, time placed, payment method/status, courier assigned yes/no.
  Never addresses, phones, names, comments or other customers. The bot is told to answer only
  Dämdi questions, in the customer's language, never to invent refunds or policies, and never to
  ask for card details. The chat shows "Don't share card details. Messages may be answered by an
  AI assistant."
- **Limits:** 1000 characters a message; 10 messages a minute and 100 a day per customer, counted
  in the database (works with several replicas). Message texts are never logged.
- **Polling, like the rest:** the open chat every 3 s, the closed button every 20 s (a dot when a
  new reply arrived; "seen" is kept in the browser), the admin inbox every 10 s.

## Partner requests (phase 7)
The landing page footer has *Contact us / Add your restaurant*: name, restaurant name, phone
or email, optional message, **no login**. Stored in order-service (`partner_requests`, V5);
admins handle them under *Requests* (status NEW → CONTACTED / REJECTED / CREATED, a private
note, a NEW count in the nav).

- **Spam:** a honeypot field (`website`, invisible to people; filled → the server answers 202 as
  usual and stores nothing, so a bot learns nothing), validation (lengths, phone-or-email), a
  gateway limit (10/min per IP, burst 5) and a database count per IP per hour
  (`PARTNER_REQUESTS_PER_HOUR`: 5 in production; 50 in the local compose file because every
  automated test run comes from one IP). The database count works with any number of replicas;
  it is a soft limit (two replicas at the same instant may let one more in).
- **Personal data:** the IP is stored only as an HMAC (keyed with `JWT_SECRET`, so no new secret;
  a plain hash of an IPv4 address could simply be reversed by trying all of them). Names,
  contacts and messages are never logged (ids only) and never go into the audit log (only
  from/to status and the restaurant id). The client IP is the last `X-Forwarded-For` entry, the
  one our gateway added; earlier entries come from the client.
- **Create restaurant:** the request's button opens the existing restaurant form, prefilled
  (name; phone if the contact is one). After restaurant-service creates the restaurant, the
  **browser** marks the request CREATED with the new id. The services do not call each other;
  if the second call fails, the admin sees a message with links to both and can mark it by hand.
  CREATED is final.
- The public form sends **no token** (`api(…, { anonymous: true })`): an expired token in the
  browser would otherwise turn a public call into a 401.

## Kitchen dashboard and new-order alert (phase 6)
**Numbers** (`GET /api/orders/restaurant/{id}/today`, order-service): one SQL query returns a
row per order (placed at, status, promised prep minutes, first Accept and first Ready from
`order_status_history`); the plain class `KitchenStats` counts, so every definition is unit
tested without a database:
- *today* is the calendar day in `ANALYTICS_TIMEZONE` (Astana), not UTC;
- *preparation time* is Accept → Ready (what the guest waits for once the kitchen said yes),
  counted on the day it became ready; admin overrides (`forced`) do not count;
- *on time*: ready within the restaurant's promised prep minutes after Accept;
- *late now*: not ready yet and past "placed + prep minutes" (the queue's red "late" rule).
No money in the response at all (staff must not see it).

**Alert** (frontend, polling only): `StaffLayout` wraps every staff page and polls the queue
(the same query as the queue page, so no extra requests). New orders are found **by id**
(`lib/newOrders.ts`), not by count. An arrival chimes (`public/sounds/new-order.mp3`), vibrates on
phones, and the tab title flashes while orders wait; the chime repeats every 20 s until every
order is accepted. Browsers allow sound only after a click: the *Sound on/off* button is that
click, the choice is remembered per device (`localStorage`), and after a reload the first click
anywhere enables it again (the page says so). Polling continues in a background tab.

## Order life cycle

```
CREATED ──► ACCEPTED ──► PREPARING ──► READY ──► PICKED_UP ──► DELIVERED
   │            │            │           │
   └────────────┴────────────┴───────────┴──► CANCELLED
```

| Step | Who may do it |
|---|---|
| CREATED → ACCEPTED → PREPARING → READY | staff of **that** restaurant |
| → CANCELLED before pickup | staff of that restaurant (**reason required**), or the customer while still CREATED |
| READY → PICKED_UP | the courier **assigned** to the order |
| PICKED_UP → DELIVERED | only `SERVICE`, i.e. after the delivery photo is verified |
| anything → anything | admin via *force status*, **reason required**, marked `forced` in history |

All of this is one plain class, `OrderTransitions`, with no Spring and no database, tested
with the full 7 × 7 status matrix for every role (`OrderTransitionsTest`). Each change writes
a row in `order_status_history` (who, which role, when, reason, forced), which is the audit
trail the admin sees.

Two people acting at once (e.g. a customer cancels while the kitchen accepts) is solved by
**optimistic locking** (`@Version` on the order). The second writer gets `409 Conflict` and
the UI reloads. An order has at most one current courier (see [Courier assignment](#courier-assignment-phase-5)).

Restaurant staff never receive money fields: `OrderDto.forViewer` sets them to `null` for
that role, on the server.

## Delivery photo flow

This is the local stand-in for the cloud chain
*Object Storage → trigger → Cloud Function → Vision API → database*.

1. The courier (status PICKED_UP) asks courier-service for an upload URL. It checks the order
   status with order-service, creates a `delivery_photos` row (PENDING) and returns a
   **presigned PUT URL** for `raw-uploads/deliveries/{orderId}/{photoId}.jpg`, valid for 5 minutes
   and bound to the content type.
2. The browser uploads **directly to object storage**. The photo never passes through our
   services, so they stay small and stateless.
3. MinIO is configured (`minio-init.sh`) to send an **event for every new object** under
   `deliveries/` to the `photo-verifier` webhook. The event is queued on disk and retried if
   the function is down. In Yandex Cloud this is an Object Storage trigger.
4. `photo-verifier` (Node + TypeScript) downloads the object and calls a `PhotoVerifier`:
   - `mock` (local): checks the file is really a JPEG/PNG (magic bytes) and between 10 KB and 10 MB.
   - In the cloud, a Yandex Vision implementation plugs in behind the same interface.

   The result JSON is written to `processed-data/verifications/...`, then reported to
   courier-service `/internal/photos/result` with a service token.
5. courier-service stores the result. If the photo is VERIFIED, it moves the order to
   DELIVERED. If REJECTED, the courier sees the reason and uploads another photo.

The service locks the assignment before issuing a URL, allowing only one pending attempt.
Every 5 seconds the cleanup job rejects attempts older than 90 seconds. The courier can then
retry manually. Late and duplicate callbacks cannot change a recorded result. The function's handler (`src/handler.ts`) takes the event, not an HTTP request.
The small `local-server.ts` wraps it for MinIO webhooks, and a cloud entry point will wrap
the same handler. `events.ts` already understands both the MinIO and the Yandex event format.

Buckets are private. Anyone viewing a photo gets a presigned GET URL valid for 10 minutes.

## Live tracking

- The courier app sends its position every **4 s** (`PUT /api/couriers/me/location`). Only the
  latest position is kept (one row per courier, an upsert), so the table never grows.
- The customer page polls `GET /api/deliveries/{orderId}/tracking` every **3 s** and moves the
  marker **smoothly** between two positions (`useAnimatedPosition`, requestAnimationFrame).
  It doesn't jump.
- The road route comes from `GET /api/routes` and is refreshed every ~15 s or when the courier
  has moved. ETA = route duration (+ remaining cooking time before pickup).

**Why polling and not WebSockets:** with a 3–4 s update rate, polling is a plain HTTP GET that
works through every proxy and load balancer and needs no sticky sessions or connection state,
which keeps the services stateless. The cost is a little more traffic. Server-sent events are the
upgrade if it ever matters.

## Maps, routing and addresses (adapters)

- **Map tiles** (browser): MapLibre GL via `react-map-gl`, a real map component, not an iframe.
  Tile source comes from `/config.json`, which the frontend container generates from env vars
  (`MAP_PROVIDER`, `MAP_TILE_URL`). The same image can use OSM or 2GIS tiles.
- **Routing** (server): `RoutingProvider` interface in courier-service with `OsrmRoutingProvider`
  (default) and `TwoGisRoutingProvider`, chosen by `ROUTING_PROVIDER`. Keys stay on the server.
  If the provider fails, `RoutingService` returns a straight line marked `approximate`, which
  the map draws dashed, so tracking never breaks because of a third party.
- **OSRM note:** the default `OSRM_URL` is the public demo server (`router.project-osrm.org`). It is
  fine for a demo but rate-limited and with no uptime guarantee. For production, self-host
  OSRM with the Kazakhstan extract or use 2GIS.
- **Addresses** (server): `GeocodingProvider` with `NominatimGeocodingProvider` (OSM, default, no
  key) and `TwoGisGeocodingProvider`, chosen by `GEOCODING_PROVIDER`. `GET /api/geocode/reverse`
  turns the customer's pin into a street address. It never fails the caller: no answer means the
  customer types the address. The coordinates are what the order really needs. Coordinates are
  not logged (a home location is personal data).
- **Customer location**: "Use my location" in the cart uses the browser Geolocation API. Browsers
  only allow it on secure pages (HTTPS or `localhost`), so a phone on `http://192.168.x.x` gets a
  clear message instead; `scripts/dev-https.sh` adds an HTTPS listener to the gateway for that.
- **Delivery radius**: an order is refused (400) when the drop-off is more than `MAX_DELIVERY_KM`
  (default 15) from the restaurant, measured in a straight line. Straight line on purpose:
  order creation then does not depend on the routing provider being up. Roads add ~20–40%. The
  cart shows the same distance and limit live (the frontend reads the same env value from
  `/config.json`).
- The courier simulator uses the same `/api/routes` as the app, so the courier drives along
  the line the customer sees.

## Storage (adapter)

`FileStorage` interface; `S3FileStorage` uses the **AWS SDK v2 with a configurable endpoint**,
so it talks to MinIO locally and Yandex Object Storage or AWS S3 in the cloud with only env
changes (`S3_ENDPOINT`, `S3_REGION`, keys).

A presigned URL's signature covers the **host name**, so it must name the host the request
finally arrives with. Two modes, chosen by `S3_PUBLIC_ENDPOINT`:

- **Set** (cloud): absolute URLs to that endpoint; browsers talk to object storage directly.
- **Empty** (local default): signed for the internal `minio:9000`, but only the path and query
  are returned (`/raw-uploads/...?X-Amz-...`). The browser sends it to its own origin, whether
  that is `localhost:8080`, `192.168.x.x:8443` on a phone, HTTP or HTTPS. The gateway forwards
  `/raw-uploads/` to MinIO with `Host: minio:9000`, exactly as signed. Without this, a phone
  would try to upload to "localhost" (itself), and an HTTPS page may not call plain-HTTP MinIO.

The photo bytes pass through nginx locally, but still never through a Java service.

### Restaurant and dish pictures (restaurant-service)
restaurant-service has its own copy of the adapter (`ImageStorage`, `S3ImageStorage`: services
share no code) and its own private bucket, `catalog-images` (`S3_BUCKET_IMAGES`). A separate
bucket, because the delivery-photo webhook fires on `raw-uploads`, and menu pictures must never
be "verified" as deliveries. Courier photos are unchanged.

1. `POST /api/restaurants/{rid}/images/upload-url {target, targetId, contentType, sizeBytes}`
   (admin, or the owner of that restaurant). Only JPEG/PNG/WebP, at most `IMAGE_MAX_BYTES`
   (5 MB). The server chooses the key, `incoming/<rid>/<target>/<id>/<uuid>`, and signs a
   5-minute PUT that includes **Content-Type and Content-Length**: storage refuses a different
   size (403), so the limit holds even though the bytes never pass a service.
2. The browser uploads straight to storage. Before that it scales the photo down to 1600 px and
   re-encodes it as JPEG (`lib/pictures.ts`, plain canvas): a 6 MB phone photo becomes a few
   hundred KB, and the photo's metadata (often the GPS position) is dropped.
3. `PUT .../image {key}` (restaurant) or `PUT .../items/{id}/image {key}` (dish). The server
   trusts nothing the client said (`ImageService`): the key must be exactly one it could have
   issued for this restaurant and target; the object must exist and be within the limit; its
   **first bytes** must be JPEG, PNG or WebP (`ImageFormat`; an SVG or HTML file renamed to
   `.jpg` is refused). Then it is copied to `images/<rid>/<uuid>.<ext>` with the *detected*
   type, and the row's `image_key` is set. The old picture is deleted **after commit**, so a
   rollback never leaves a row pointing at a deleted file.
4. `DELETE .../image` goes back to the letter placeholder.

- **Showing:** `imageUrl` in every restaurant and menu response is a presigned GET link
  (1 h). Same field, same meaning ("a URL to show") as before, so existing clients keep
  working. `ImageUrls` reuses a link while it has more than half its life left: the same
  picture keeps the same URL for ~30 min, so the browser cache works across the app's
  regular refreshes. Without a signature the bucket answers 403.
- **Fallback:** no picture, or one that does not load (expired link, storage down) → the
  first-letter placeholder (`components/Picture.tsx`), never a broken-image icon.
- **Clean-up:** uploads never confirmed stay under `incoming/`; a bucket **lifecycle rule**
  deletes them after a day (`minio-init.sh`; a standard S3 feature, also in Yandex Object
  Storage).
- **Demo pictures:** 12 CC0 photos in `deploy/compose/seed-images/` (sources in `CREDITS.md`),
  uploaded under `seed/` by `minio-init`. Keys outside `images/` are never deleted, so
  removing a demo picture in the app does not delete the shared file.
- Not done on purpose: server-side resizing / thumbnails (would need an image library or a
  function; the browser already sends small files), and virus scanning (only checked image
  formats are ever served, with the detected Content-Type and `nosniff`).

**MinIO image note:** the official `minio/minio` and `minio/mc` images are no longer
published. Compose uses the community rebuild `pgsty/minio` / `pgsty/mc` with **pinned tags**.
It only matters locally, because in the cloud this is the provider's object storage.

## 12-factor checklist

| Rule | How |
|---|---|
| Config from env | every URL, port, key and secret; `application.yml` only has `${VAR:default}` |
| No secrets in git | `.env` is git-ignored; `.env.example` holds clearly local-only values |
| Profiles | `dev` (seed data) / `prod` (no seed); same image for both |
| One image per service | multi-stage Dockerfiles; JVM images run as user `damdi`, nginx images unprivileged |
| Stateless | no sessions, no local files; positions in DB, photos and pictures in object storage |
| Health | liveness + readiness (readiness includes the DB) on management port 8081 |
| Metrics | `/actuator/prometheus` on 8081 |
| Logs | one JSON object per line on stdout (ECS format) with `requestId`; **ids only, no names, emails, phones or addresses** |
| Graceful shutdown | `server.shutdown=graceful`; in-flight requests finish |
| DB starts late | Flyway retries the connection (`connect-retries: 30`); compose restarts on failure |
| Backing services as attached resources | DB, storage, routing, verifier all behind URLs/adapters |

## Web app navigation
One React app for every role (`frontend/src/router.tsx`):

| URL | Who | Behaviour |
|---|---|---|
| `/` | everyone | landing page with the restaurant list; signed-in users go to their own area |
| `/login`, `/register` | guests | after login: back to the page that needed it, else the role's home |
| `/restaurants`, `/cart`, `/orders/...` | customer | |
| `/kitchen`, `/kitchen/stop-list` | staff | order queue; sold out / back in stock |
| `/owner`, `/owner/restaurant`, `/owner/menu` | owner | analytics; pause, details, hours; menu editor |
| `/courier` · `/admin/...` | courier · admin | Courier statistics use `GET /api/analytics/courier?days=7` (1–366 days, JWT courier only). Estimated earnings sum delivery fees by the final DELIVERED event in the analytics time zone.  `/admin/restaurants/:id` = the owner's editors for any restaurant |
| a protected URL while logged out | | → login, then back to that URL |
| a URL of another role | | **403 page** naming the role it is for, with a link home |
| unknown URL | | **404 page** |
| a page crashes | | error page (router `errorElement`), never a blank screen |

*Log out* goes to the start page; an expired token (timer or a 401 from the API) goes to the
login page with a "session ended" note. The guards only help navigation; the API checks
every request again.

## Correlation id
The gateway keeps an incoming `X-Request-Id` or creates one, and logs it. Each service's
`CorrelationIdFilter` puts it in the logging context (`requestId` field) and returns it in
the response. The outgoing REST clients forward it. One `grep <id>` follows a request through
every service. The photo flow crosses an asynchronous boundary (storage event), so it is
followed by object key and order id instead.

## Errors
All services return **RFC 9457 problem details** (`application/problem+json`): `status`,
`title`, `detail`, and for validation errors an `errors` list of `{field, message}`.
Status codes: 400 validation, 401 no/bad token, 403 role not allowed, 404 not found *or not
yours* (so ids of other people's orders are not confirmed to exist), 409 illegal transition or
concurrent change, 503 a dependency is down.

**403 or 404?** The rule the tests check:

| Situation | Answer | Example |
|---|---|---|
| your role may not use this endpoint at all | 403 | customer on `/api/admin/**`, staff on analytics |
| the endpoint takes a restaurant id that is not yours | 403 | staff B on restaurant A's queue, owner B on A's analytics or menu |
| a single order / delivery / photo that is not yours | **404** | customer B reads A's order, courier 2 tracks courier 1's delivery |
| your order, but you may not make this step | 403 | customer cancels after the kitchen accepted |
| nobody may make this step from this status | 409 | READY → PREPARING, any cancel after pickup |

A restaurant id is public (it is in the restaurant list), so a 403 there reveals nothing;
an order id is private, so "not yours" looks exactly like "does not exist".
Known quirk, kept for compatibility: a cancel without the required reason answers 403, not 400.

## Money
Amounts are **integers in tiyn** (1 ₸ = 100 tiyn), with names ending in `Minor`. Integers avoid
floating-point rounding, and the price is always computed **on the server** from
restaurant-service data. The client never sends prices.

## Tests

| Layer | Where | What it proves |
|---|---|---|
| Role matrix | `*RoleMatrixTest` in each service | every endpoint × every caller (anonymous, 5 roles, `SERVICE`, and each allowed role with a temporary password) → 401 / 403 / allowed; the table is the contract, also for the mobile courier app |
| Ownership (A vs B) | `OrderAccessTest`, `DeliveryAccessTest`, `RestaurantAccessTest` | who may see which order, delivery, restaurant |
| Status transitions | `OrderTransitionsTest` | the graph, who may make each step, cancel at every status × every caller, every invalid move → 409 |
| Through the gateway | `e2e/tests/authz.spec.ts` | the same A-vs-B cases with real tokens and seed data |
| Main flow in browsers | `e2e/tests/order-flow.spec.ts` | customer orders → kitchen cooks → courier delivers with a photo → customer sees *Delivered* |
| Accounts in browsers | `e2e/tests/accounts.spec.ts` | admin reset → *Set a new password*; block ends a live session; 5 wrong passwords lock; Account page |
| Restaurants | `e2e/tests/restaurants.spec.ts` | a placed order keeps its price; owner edits menu, staff stop list, customer sees both; pause and hours refuse orders; other owner 403; blocked owner 401 in restaurant-service |
| Checkout | `e2e/tests/checkout.spec.ts` | address fields, card, confirm sheet, refund on cancel; price changed between quote and confirm → 409 → new total; kitchen and assigned courier contact rules, cash to collect; old request shape |
| Dishes | `e2e/tests/dishes.spec.ts` | bottom sheet (Add, Back, Escape, link); owner's nutrition shown; asked after delivery, stars, final, "New" until 3; other customer 404, not delivered 400 |
| Courier assignment | `DispatchIntegrationTest` (Testcontainers, real PostgreSQL), `e2e/tests/dispatch.spec.ts` | cascade, give back, reassign, cancel, and the races (see [Courier assignment](#courier-assignment-phase-5)); in the browser: offer with countdown, decline, admin banner and assign, give back, accept |
| Kitchen dashboard | `KitchenStatsTest`, `newOrders.test.ts`, `e2e/tests/kitchen.spec.ts` | day boundary in Astana time, Accept → Ready over midnight, 7-day window, on time, late now, no money fields; new orders by id; in the browser: tiles, sound on (remembered), chime, banner, NEW badge, title, alert on the Today page |
| Support chat | `GeminiAssistantTest`, `SupportServiceTest`, `DemoAssistantTest`, `supportUnread.test.ts`, `e2e/tests/support.spec.ts` | Gemini against a fake server (request shape, key header, retry on 429/503 with backoff, no retry on 400, timeout, total budget, blocked/empty/malformed answers); fallback → NEEDS_HUMAN; bot silent with an operator; late bot answer dropped; only whitelisted order fields reach the bot; rate limits; in the browser: bot answer → hand-over → admin reply → "new reply" dot → hand back |
| Partner requests | `PartnerRequestServiceTest`, `contact.test.ts`, `e2e/tests/partner.spec.ts` | validation, honeypot stores nothing, per-IP limit, keyed IP hash, CREATED rules, audit without personal data, client IP from the gateway; in the browser: landing form → inbox → prefilled restaurant → CREATED with link |
| Pictures | `e2e/tests/pictures.spec.ts` | owner uploads in the browser, customer sees it; unsigned link 403; non-images and oversized files refused; other owner / staff 403; broken link → placeholder |
| Smoke | `scripts/smoke-test.sh` | the whole API flow with curl, in ~5 s |

The seed has every role twice (customer, customer2, staff/staff2, owner/owner2, courier…courier3)
so tenant isolation can be tested with real accounts. `scripts/reset-demo.sh` restores it.

The gateway looks service names up again at request time (`resolver` + variables in
`proxy_pass`, cached 10 s). Without that, nginx keeps the IPs it saw at startup, and after a
service container is re-created (new IP) requests go to the wrong container.

## Phase 2 (cloud): what maps to what
Nothing is built for this yet (no Terraform/Kubernetes/CI, as agreed); this is the map.

| Local | Yandex Cloud |
|---|---|
| nginx gateway | Application Load Balancer (or API Gateway); same path rules |
| 3 service containers | Serverless Containers or Managed Kubernetes, one image each |
| frontend container | Object Storage static website + CDN (or the same container) |
| Postgres with 3 databases | Managed PostgreSQL |
| MinIO + webhook | Object Storage + trigger |
| photo-verifier container | Cloud Function (same handler) + Yandex Vision verifier |
| `.env` | Lockbox secrets → env vars |
| JSON logs on stdout | Cloud Logging |
| `/actuator/prometheus` | Monitoring (Prometheus remote write) |

## Known limitations (phase 1)
- Payments are not part of the brief: orders are paid "on delivery".
- One cart = one restaurant (like most delivery apps).
- Location sharing (customer and courier GPS) needs HTTPS on phones: run `scripts/dev-https.sh`.
  The self-signed certificate shows a warning once; with mkcert there is none.
- The public OSRM server can be slow or rate-limited (see above).
- Pictures are not resized on the server: a client that skips the app's downscaling can upload
  up to 5 MB, which is then shown as is.

## Localization

### Interface

The SPA loads the language list and default from nginx's public `/config.json` before importing
the router. i18next handles interpolation and fallback for static labels, including module-level
navigation and status maps. Readable English phrases are the lookup keys. Missing values use the
configured default, Russian, then English. Vite discovers the JSON catalogs at build time.
React escapes rendered text. The app stores the choice locally, sets the document language and
reloads the current URL to rebuild static labels and clear localized query results. Unsaved drafts
can be lost on a language switch. Browser preferences are used for guests without a saved choice.
For signed-in users, order-service stores a validated nullable language via the existing profile
API and returns it on login. Times use the platform time zone and display formatting uses Intl.
API status constants, free-form support messages, partner requests and order comments stay unchanged.

### Catalogue

Restaurant-service V5 records the configured source language on each restaurant, category and
item. A repeatable migration updates insert defaults when configuration changes. Source columns
remain authoritative. The translation_sources view exposes only name and description (name only
for categories) to the worker. It never selects address, phone, contact, order or profile fields.
One content_translations row per entity type, ID, field and target language stores the value,
origin, source SHA-256, status, attempt count and scheduling metadata. An owner's manual save
sets MANUAL and OK. A source change invalidates AUTO values in the same database transaction,
while a MANUAL hash mismatch means review required. Deletion removes associated rows.
Explicit reset gives the field back to AUTO. The audit event stores field names and language only.

Public reads batch the translations for the returned objects. Each field uses a usable requested
value, then source, then another nonempty usable value in language-code order. No provider call
or provider diagnostic is part of a read. Search still matches source names and cuisines.
Management and kitchen stop-list reads explicitly use the source. Internal item lookup remains
source-only. Orders keep restaurant and item names and prices as placed, even after a language
switch or a menu edit. All prices remain integer tiyn.

### Failure handling and limits

A scheduled scan adds missing targets in batches of 500 every five seconds, including existing
menus and new languages. This trades a short discovery delay and recurring database scans for
simple backfill without a broker. Each worker locks one due row using FOR UPDATE SKIP LOCKED,
reserves a database-backed restaurant quota slot for the current minute and commits a 45-second
lease. The provider runs without a transaction or checked-out connection. Only a matching lease,
origin and source hash can commit the result. Interrupted jobs can be reclaimed. A crash after a
remote call may cost a duplicate call, but cannot overwrite a newer edit.

Yandex has a five-second try limit, at most three HTTP tries within twelve seconds and short
backoff for timeout, network failure, 429 and 5xx. One field reservation covers those HTTP tries.
Transient failures get up to five job attempts with 15, 30, 60 and 120 second delays.
An auth error or three consecutive failures pause that replica for a minute. Other 4xx responses,
malformed output and empty answers require explicit retry. Only a failure kind is retained.
Translations are limited to 2,000 characters. Existing source limits are stricter.
Manual mode stops discovery and delivery. Previously successful translations remain readable.
Enabling the worker resumes queued work. No provider credentials appear in runtime web config.
