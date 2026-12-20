# API

The full, always-current reference is the **OpenAPI spec of each service**
(generated from the code with springdoc):

| Service | Swagger UI (dev, direct port) | Spec |
|---|---|---|
| restaurant-service | http://localhost:8101/swagger-ui.html | `/v3/api-docs` |
| order-service | http://localhost:8102/swagger-ui.html | `/v3/api-docs` |
| courier-service | http://localhost:8103/swagger-ui.html | `/v3/api-docs` |

In Swagger UI, call `POST /api/auth/login` on order-service, then paste the token into
*Authorize*. The same token works on all three services.

## Conventions
- **One entry point**: clients call `http://<gateway>/api/...`; the gateway routes by path prefix
  (`/api/restaurants` → restaurant, `/api/auth|orders|analytics|admin` → order,
  `/api/couriers|deliveries|routes|geocode` → courier, `/raw-uploads/...` → object storage).
- **Auth**: `Authorization: Bearer <JWT>`. Public endpoints: login, register, restaurant list/details/menu.
- **JSON** everywhere; ids are UUIDs; times are ISO-8601 UTC; dates `yyyy-MM-dd`.
- **Money**: integers in tiyn (`...Minor`, 1 ₸ = 100). Staff responses have money fields set to `null`.
- **Coordinates**: `lat`/`lng` fields; route geometry is GeoJSON order `[lng, lat]`.
- **Errors**: RFC 9457 `application/problem+json` (`status`, `title`, `detail`, optional `errors[{field,message}]`).
  404 also means "exists but is not yours".
- **Tracing**: send `X-Request-Id` to choose the correlation id; it is echoed back.
- `/internal/**`: service-to-service only (role `SERVICE`), never routed by the gateway.
  A `SERVICE` token is refused (403) on every `/api/**` endpoint.
- **Tokens** carry `ver` (token version) and, after an admin password reset, `pwdChange: true`.
  A `pwdChange` token is refused (403) everywhere except `GET /api/auth/me` and
  `POST /api/auth/password`. Mobile clients: check `user.mustChangePassword` after login.
- 403 vs 404: see [architecture.md](architecture.md#errors). Short version: 404 for a single
  order/delivery that is not yours, 403 for an endpoint or restaurant you may not use.

- **`imageUrl`** (restaurants, menu items) is a short-lived presigned link (valid ≥ 30 min) when
  a picture was uploaded, so show it soon after fetching and re-fetch the menu rather than
  storing the URL. `null` = no picture: show a placeholder. Updating a dish without `imageUrl`
  keeps its picture.
- **Placing an order (phase 4, all optional, so older clients keep working):**
  - `address {street, building, apartment?, entrance?, floor?, intercom?}`: when given, the server
    builds `dropoffAddress` from it ("street building") and `dropoffAddress` may be left out;
    without it, `dropoffAddress` is required as before.
  - `contactPhone`: missing = the phone from the customer's profile.
  - `paymentMethod`: `CASH` (default) or `CARD`. Card is a demo: no card data, nothing charged.
  - `expectedTotalMinor`: the total the customer confirmed (from `/quote`). If the server's total
    differs (a price changed meanwhile), the answer is **409** and nothing is saved.
  - Optional `Idempotency-Key` header on `POST /api/orders` (UUID). Reuse it with the same payload
    after an uncertain response to get the existing order. Changing the payload returns 409.
    Keys are scoped to the signed-in customer.
- **Orders** also carry `address`, `contactPhone`, `paymentMethod` and `paymentStatus`
  (`PAY_ON_DELIVERY`, `PAID`, `REFUNDED` (card, cancelled), `NOT_PAID` (cash, cancelled)).
  Restaurant staff see only the phone on their own restaurant's CREATED, ACCEPTED, PREPARING
  and READY orders. Owners and unassigned couriers see neither field. Assigned couriers lose
  access to both fields after delivery. `dropoffAddress` remains visible.
- **Menu items** also have `nutrition` (`{weightGrams, kcal, proteinG, fatG, carbsG}`, each
  nullable; the whole object null when nothing was given; on update missing = unchanged) and
  `rating` (`{count, average}`; `average` is null below 3 ratings: show "New").

## Endpoints

### restaurant-service
| Method & path | Who | What |
|---|---|---|
| GET `/api/restaurants?q=&cuisine=&includeInactive=` | public | list / search (`includeInactive` for admin). Each restaurant has `phone`, `openingHours`, `acceptingOrders`, `openNow`, `opensAt` (see [open or closed](architecture.md#restaurants-open-or-closed)) |
| GET `/api/restaurants/{id}` | public | one restaurant |
| GET `/api/restaurants/{id}/menu` | public | restaurant + menu grouped by category |
| POST `/api/restaurants` | admin | create |
| PUT `/api/restaurants/{id}` | admin, owner (own) | update details; optional fields: missing = unchanged, `""` = cleared |
| PATCH `/api/restaurants/{id}/active` | admin | show / hide |
| PATCH `/api/restaurants/{id}/accepting-orders` `{acceptingOrders}` | admin, owner (own) | pause / resume taking orders |
| PUT `/api/restaurants/{id}/opening-hours` `{days: [{day: 1-7, opens: "HH:mm", closes: "HH:mm"}]}` | admin, owner (own) | the whole week; a missing day = closed, `[]` = always open, closes ≤ opens = past midnight |
| POST, PUT, DELETE `/api/restaurants/{rid}/categories[/{cid}]` | admin, owner (own) | menu categories |
| POST, PUT, DELETE `/api/restaurants/{rid}/items[/{itemId}]` | admin, owner (own) | menu items |
| PATCH `/api/restaurants/{rid}/items/{itemId}/availability` | admin, owner, staff (own) | sold out / back |
| POST `/internal/menu-items/lookup` | SERVICE | current names and prices for an order, plus `openNow`, `opensAt` |
| PUT `/internal/menu-items/{itemId}/rating` `{count, average}` | SERVICE | order-service: a dish's rating totals; a smaller count than stored is ignored |
| PUT `/internal/users/{userId}/token-version` `{version}` | SERVICE | order-service: tokens of this user below `version` are revoked here |
| POST `/api/restaurants/{rid}/images/upload-url` `{target: RESTAURANT\|MENU_ITEM, targetId, contentType, sizeBytes}` | admin, owner (own) | 5-minute presigned PUT for one JPEG/PNG/WebP up to `maxBytes` (5 MB); send `headers` and exactly `sizeBytes` |
| PUT `/api/restaurants/{rid}/image` `{key}` | admin, owner (own) | use the uploaded picture for the restaurant; 400 if the key was not issued for it, the file is missing, too large or not really an image |
| DELETE `/api/restaurants/{rid}/image` | admin, owner (own) | remove it (the app shows the first letter) |
| PUT, DELETE `/api/restaurants/{rid}/items/{itemId}/image` | admin, owner (own) | the same for a dish |
| GET `/api/admin/restaurant-audit?actorId=&action=&targetType=&targetId=&restaurantId=&from=&to=&page=&size=` | admin | restaurant and menu audit log (the gateway routes this one admin path here) |

#### Catalogue languages

The public list, single restaurant and menu GETs accept `?lang=kk` or a weighted
`Accept-Language` header (including regional tags). An explicit query wins. With neither
or an unsupported query (including the SPA's `?lang=source`), the original DTO is returned.
For a supported language the response keeps `name` and `description` and adds `language`
(the name's language), `nameLanguage` and, where applicable, `descriptionLanguage`.
Each field independently falls back to source and then another available value.
Original POST and PUT bodies still edit source only.

| Route | Access | Result |
|---|---|---|
| GET `/api/restaurants/{rid}/translations` | admin, own restaurant owner | `{automatic,fields:[{entityType,entityId,field,sourceLanguage,sourceText,lang,value,origin,status,review}]}` |
| PUT `/api/restaurants/{rid}/translations` | admin, own restaurant owner | 204, one field per request |

Example manual edit (replace the ID with the item's ID):

```json
{"entityType":"MENU_ITEM","entityId":"33333333-0000-4000-8000-000000000101","field":"name","lang":"kk","value":"Самса"}
```

Use `"reset":true` instead of `value` to request automatic translation, retry a failure or
discard a manual override. Repeating a pending or successful AUTO request is a no-op.
Fields are `name` for CATEGORY and `name` or `description` for RESTAURANT and MENU_ITEM.
Missing rows have nullable language, value, origin and status. A language absent for a field
has no translation. Origins are AUTO or MANUAL, statuses OK, PENDING or FAILED.
Review flags indicate a manual translation made against older source text.
Invalid fields, empty or oversized values (>2,000 characters), unsupported or source target
languages and disabled reset return 400. Unauthenticated requests return 401, forbidden roles
and owners of another restaurant 403, missing entities or entities outside the specified
restaurant 404. Translation edits produce TRANSLATION_UPDATED in restaurant audit.

### order-service
| Method & path | Who | What |
|---|---|---|
| POST `/api/auth/login` | public | email + password → `{token, user}`; 401 wrong, 403 blocked, 429 locked (5 wrong in a row → 15 min) |
| POST `/api/auth/register` | public | new customer account (+ token) |
| GET `/api/auth/me` | any (also with a temporary password) | own profile including nullable `language`; `mustChangePassword`, `lockedUntil` |
| PATCH `/api/auth/me` `{fullName?, phone?, language?}` | any | edit own supported language, name / phone (`""` removes the phone) |
| POST `/api/auth/password` `{currentPassword?, newPassword}` | any (also with a temporary password) | new password → new `{token, user}`; other sessions end. `currentPassword` is not needed right after an admin reset |
| POST `/api/orders/quote` `{restaurantId, items, dropoffLat, dropoffLng}` | customer | `{itemsTotalMinor, deliveryFeeMinor, totalMinor, distanceKm}`: what the order would cost now, same checks as placing it; saves nothing |
| POST `/api/orders` | customer | place order; prices from restaurant-service; 400 if the restaurant is closed or paused, or the drop-off is over `MAX_DELIVERY_KM` from it. Optional (phase 4): `address`, `contactPhone`, `paymentMethod`, `expectedTotalMinor` (see below) |
| GET `/api/orders/my` | customer | own orders |
| GET `/api/orders/my/to-rate` | customer | recently delivered orders with dishes still to rate, newest first |
| GET `/api/orders/{id}/ratings` | customer (own) | the order's dishes with the customer's `stars` (null = not rated), `canRate`, `rateUntil` |
| POST `/api/orders/{id}/ratings` `{ratings: [{menuItemId, stars: 1-5}]}` | customer (own) | rate dishes of a DELIVERED order within 14 days; 400 not delivered / too late / not in the order, 409 already rated (final) |
| GET `/api/orders/{id}` | involved users, admin | one order with items and history |
| POST `/api/orders/{id}/transitions` `{to, reason?}` | depends on step (see [life cycle](architecture.md#order-life-cycle)) | change status |
| GET `/api/orders/restaurant/{rid}?active=` | staff, owner (own) | kitchen queue / history |
| GET `/api/orders/restaurant/{rid}/today` | staff, owner (own), admin | phase 6: `ordersToday`, `inQueue` (by status), `readyToday`, `cancelledToday`, `avgPrepMinutes` and `avgPrepMinutes7Days` (Accept → Ready, null if none), `onTimePercent`, `lateNow`, `byHour` (24). Days in `ANALYTICS_TIMEZONE`. No money fields |
| GET `/api/orders/available` | courier | orders that can be claimed |
| GET `/api/orders/courier?active=` | courier | own deliveries |
| GET `/api/analytics/restaurants/{rid}?from=&to=` | owner (own), admin | KPIs, per day, top items |
| GET `/api/analytics/platform?from=&to=` | admin | same + per restaurant, delivery fees |
| GET `/api/admin/orders?status=&restaurantId=&page=&size=` | admin | all orders, paged |
| GET `/api/admin/orders/active-counts` | admin | open orders per status |
| POST `/api/admin/orders/{id}/force-status` `{status, reason}` | admin | override (audited) |
| GET, POST `/api/admin/users`, PATCH `/api/admin/users/{id}` | admin | user management; PATCH `{enabled:false}` blocks (sessions end at once) |
| POST `/api/admin/users/{id}/reset-password` | admin | → `{temporaryPassword}`, shown once; user must set a new one at next login |
| GET `/api/admin/audit?actorId=&action=&targetType=&targetId=&from=&to=&page=&size=` | admin | audit log, newest first |
| POST `/api/partner-requests` `{name, restaurantName, contact, message?, website}` | **public** (no login) | phase 7: "add your restaurant". `contact`: a phone or an email. `website` is a honeypot: leave it empty (filled → 202, nothing stored). 202 `{received:true}`; 400 per-field `errors`; 429 too many from one IP (gateway: 10/min; server: `PARTNER_REQUESTS_PER_HOUR`, 5 in production) |
| GET `/api/admin/partner-requests?status=&page=&size=` | admin | `{requests: page, counts: {NEW, CONTACTED, CREATED, REJECTED}}`, newest first |
| GET `/api/admin/partner-requests/{id}` | admin | one request; `contactKind` PHONE/EMAIL, `handledByName`, `restaurantId` once CREATED |
| PATCH `/api/admin/partner-requests/{id}` `{status?, note?, restaurantId?}` | admin | NEW ⇄ CONTACTED ⇄ REJECTED; CREATED needs `restaurantId` (400 otherwise) and is final (409 afterwards). Status changes are audited (`PARTNER_REQUEST_STATUS_CHANGED`, no personal data) |
| GET `/api/support/conversation` | customer | phase 8: `{id, status, messages[{id, author, authorName, text, createdAt}]}`; `id` null before the first message. `status`: BOT / HUMAN / NEEDS_HUMAN; `author`: CUSTOMER / BOT / ADMIN (operators are shown as "Operator") |
| POST `/api/support/messages` `{text}` | customer | max 1000 characters. **Waits for the bot** (up to ~20 s) and returns the whole conversation. When the bot hands over, `status` becomes NEEDS_HUMAN; if the AI provider fails, the reply is the fixed "an operator will reply" text. 429: more than 10 a minute or 100 a day |
| GET `/api/admin/support?status=&page=&size=` | admin | `{conversations: page of {id, customerId, customerName, status, waiting, lastAuthor, lastText, lastMessageAt}, counts, waiting}`, waiting for an operator first |
| GET `/api/admin/support/waiting` | admin | `{waiting}` for the nav badge |
| GET `/api/admin/support/{id}` | admin | the whole conversation, with the customer's name and email and the operators' names |
| POST `/api/admin/support/{id}/messages` `{text}` | admin | answer as an operator; the conversation becomes HUMAN (the bot stays silent) |
| POST `/api/admin/support/{id}/hand-back` | admin | the bot answers the next message again |
| POST `/internal/orders/{id}/assign-courier` | SERVICE | courier claimed the order |
| GET `/internal/orders/{id}` | SERVICE | read an order |
| POST `/internal/orders/{id}/status` | SERVICE | DELIVERED after photo check |
| POST `/internal/orders/{id}/unassign-courier` `{courierId}` | SERVICE | phase 5: the courier gives the order back; only that courier, only before pickup (409 otherwise) |
| POST `/internal/orders/{id}/reassign-courier` `{courierId, adminUserId, reason?}` | SERVICE | phase 5: admin hands an active order to another courier; audited as `ORDER_COURIER_REASSIGNED` |

### courier-service
| Method & path | Who | What |
|---|---|---|
| GET `/api/couriers/me` | courier | profile, availability, last position |
| PATCH `/api/couriers/me/availability` `{available}` | courier | online / offline |
| PUT `/api/couriers/me/location` `{lat, lng, heading?}` | courier | position, every 3–5 s |
| GET `/api/couriers` | admin | all couriers with positions |
| PATCH `/api/couriers/{id}/active` | admin | (de)activate |
| POST `/api/deliveries/{orderId}/claim` | courier (online) | take an order from the list (unchanged); 409 if another courier has it. Withdraws an open offer for it |
| GET `/api/deliveries/offers` | courier | phase 5: the open offer (list of 0 or 1): order, pickup/drop-off, `distanceKm`, `cashToCollectMinor`, `expiresAt`, `secondsLeft` (server clock). Poll every ~2 s while online. Background clients send `?background=true` to avoid extending availability |
| POST `/api/deliveries/offers/{offerId}/accept` | courier (online, own offer) | → the assignment (same as claim). 409 when the offer ran out, was withdrawn or answered; 404 for someone else's offer |
| POST `/api/deliveries/offers/{offerId}/decline` | courier (own offer) | 204; the next courier gets the offer at once. This courier is not offered this order again |
| POST `/api/deliveries/{orderId}/give-back` `{reason?}` | assigned courier | phase 5: "can't deliver" before pickup; 204, the order is offered to the next courier (not to this one again). 409 after pickup, 404 if not yours |
| GET `/api/admin/deliveries/alerts` | admin | phase 5: orders nobody accepted (`orderId, restaurantName, dropoffAddress, since, offersMade`) |
| GET `/api/admin/deliveries/{orderId}` | admin | offers made (who, distance, answer) and every courier the order had (`releaseReason`: `GIVEN_BACK`, `REASSIGNED`, `CANCELLED`) |
| POST `/api/admin/deliveries/{orderId}/assign` `{courierId, reason?}` | admin | give an active order (also on the way) to this courier; the previous one is released; audited in order-service |
| GET `/api/deliveries/{orderId}/tracking` | customer, courier, restaurant of the order; admin | live position + pickup/drop-off |
| POST `/api/deliveries/{orderId}/photos/upload-url` `{contentType}` | assigned courier, PICKED_UP | presigned PUT (relative locally). 409 while a photo is pending or verified. Pending attempts time out after 90 s plus up to one cleanup interval (5 s) |
| GET `/api/deliveries/{orderId}/photos` | involved users, admin | photos + status + presigned GET |
| GET `/api/routes?fromLat&fromLng&toLat&toLng` | any logged-in user | road route, distance, duration, `approximate` flag |
| GET `/api/geocode/reverse?lat&lng` | any logged-in user | street address for a point (`label` null if unknown) |
| POST `/internal/couriers` | SERVICE | courier profile for a new courier user |
| PATCH `/internal/couriers/by-user/{userId}` `{name?, phone?, active?}` | SERVICE | order-service keeps name/phone in step; `active:false` when the user is blocked |
| POST `/internal/photos/result` | SERVICE | verification result from the function |
| PUT `/internal/dispatches/{orderId}` | SERVICE | phase 5: order-service after PREPARING / READY / CANCELLED (and any admin override), with what an offer shows; idempotent |

## Example: place and follow an order with curl
```bash
G=http://localhost:8080
TOKEN=$(curl -s $G/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"customer@damdi.kz","password":"demo1234"}' | jq -r .token)

curl -s $G/api/orders -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{
  "restaurantId": "11111111-0000-4000-8000-000000000001",
  "items": [{"menuItemId": "33333333-0000-4000-8000-000000000101", "quantity": 2}],
  "dropoffAddress": "Mangilik El Ave 20", "dropoffLat": 51.122, "dropoffLng": 71.440
}' | jq '{id, status, totalMinor}'
```
`scripts/smoke-test.sh` is a complete, commented example of every role's calls.
