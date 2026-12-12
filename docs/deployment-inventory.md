# Dämdi: technology inventory for cloud deployment

State: after Phase 4 (commit `bf07f95`). Everything runs locally with `docker compose`
(`deploy/compose/`). This file lists what exists, what each part needs from the platform, and
what does not exist yet. The target cloud so far is Yandex Cloud, but nothing is cloud-specific.

## 1. What runs (8 containers + 1 init job)

| Container | Technology | Listens on | Keeps state? | Needs from the platform |
|---|---|---|---|---|
| `gateway` | nginx 1.29 (unprivileged), config from templates + env | 8080 (HTTP), 8443 (optional HTTPS) | no | the single public entry point; path routing (section 5) |
| `frontend` | React SPA built with Vite, served by nginx | 8080 | no | static files + `/config.json` generated from env at start |
| `restaurant-service` | Java 21, Spring Boot 4.2 | 8080 app, 8081 management | no (DB + S3) | Postgres DB `damdi_restaurant`, S3 bucket `catalog-images` |
| `order-service` | Java 21, Spring Boot 4.2 | 8080 app, 8081 management | no (DB) | Postgres DB `damdi_order`; calls restaurant- and courier-service |
| `courier-service` | Java 21, Spring Boot 4.2 | 8080 app, 8081 management | no (DB + S3) | Postgres DB `damdi_courier`, S3 bucket `raw-uploads`; calls order-service and public map APIs |
| `photo-verifier` | Node 24 + TypeScript, AWS SDK for JS v3 (S3) | 8090 (local wrapper) | no | an S3 event trigger (new object in `raw-uploads`); writes to `processed-data`; calls courier-service |
| `postgres` | PostgreSQL 17 | 5432 | **yes** | one server with 3 databases and 3 users |
| `minio` | MinIO (S3-compatible; image `pgsty/minio`) | 9000 S3 API, 9001 console | **yes** | 3 buckets + storage webhook to photo-verifier |
| `minio-init` (runs once) | MinIO client `mc` | | | creates buckets, private policy, event, lifecycle rule, uploads demo pictures |

Also in the repo, not deployed: `scripts/courier-sim` (Node script that plays a courier phone for
demos), `scripts/smoke-test.sh` (bash + curl + jq), `e2e/` (Playwright), `scripts/reset-demo.sh`.

## 2. Technology stack and versions

**Backend (3 services, each its own Maven project, `kz.damdi.*`)**
- Java 21 (Eclipse Temurin), Spring Boot 4.2.0, Maven wrapper.
- Spring Web MVC, Spring Data JPA (Hibernate, `ddl-auto=validate`), JdbcClient, Bean Validation.
- Spring Security as OAuth2 Resource Server: **HS256 JWT** checked by every service with the
  shared `JWT_SECRET`. No external identity provider; users live in order-service.
- Flyway: versioned migrations run **automatically at startup**; demo seed (`R__demo_data.sql`)
  only with profile `dev`. Profile `prod` = schema only.
- springdoc-openapi 3.2.1: Swagger UI per service at `/swagger-ui.html`, spec at `/v3/api-docs`.
- AWS SDK for Java v2 (2.60.0), S3 client + presigner (restaurant-service, courier-service).
- Actuator + Micrometer Prometheus; Spring Boot structured JSON logging (ECS) on stdout.
- BCrypt passwords; optimistic locking (`@Version`) on orders.
- Images: `eclipse-temurin:21-jdk-alpine` build → `21-jre-alpine` runtime, non-root user
  (numeric uid/gid 10001, so Kubernetes' `runAsNonRoot` can verify it).

**Frontend**
- React 19, TypeScript 7, Vite 8, Tailwind CSS 4, React Router 8, TanStack Query 5 (polling, no
  WebSockets), MapLibre GL 6 + react-map-gl 8 (maps), Recharts 3 (admin charts).
- Tests: Vitest (unit), Playwright (end-to-end, needs Chromium).
- Image: `node:24-alpine` build → nginx unprivileged.

**Photo verifier ("serverless function")**
- Node 24, TypeScript, AWS SDK for JS v3 (S3, SQS, Rekognition). `src/handler.ts` is the function
  itself (AWS Lambda entry point `handler.handler`); `src/local-server.ts` is only the local HTTP
  wrapper that receives MinIO webhooks.
- `VERIFIER_PROVIDER`: `mock` locally, `rekognition` on AWS (Amazon Rekognition DetectLabels;
  `DELIVERY_LABELS`, `DELIVERY_MIN_CONFIDENCE`); a Yandex Vision implementation is planned.
- `RESULT_SINK`: `http` locally (POST to courier-service, needs `COURIER_SERVICE_URL`,
  `JWT_SECRET`), `sqs` on AWS (`RESULTS_QUEUE_URL`; courier-service reads the queue when
  `PHOTO_RESULTS_QUEUE_URL` is set). S3 endpoint and keys optional: empty = AWS S3 with the
  function's IAM role.

## 3. Database (PostgreSQL 17)

- One server, **three databases, three users** (one per service; no service reads another's
  database). Created locally by `deploy/compose/postgres-init.sh`. In the cloud: create the same
  DBs/users in a managed cluster.
  - `damdi_restaurant` / `RESTAURANT_DB_USER`
  - `damdi_order` / `ORDER_DB_USER`
  - `damdi_courier` / `COURIER_DB_USER`
- Each service user must be allowed to create tables in its own DB (Flyway migrates at startup).
  Flyway takes a lock, so several replicas starting at once are safe.
- Connection: `DB_URL` (JDBC URL), `DB_USER`, `DB_PASSWORD` per service. Managed Postgres usually
  requires SSL: add `?sslmode=verify-full` (+ CA cert) to `DB_URL`.
- Backups: none locally. Use the managed service's backups.
- Production must run with `SPRING_PROFILES_ACTIVE=prod` (no demo users with password demo1234).

## 4. Object storage (S3 API; MinIO locally)

All buckets are **private**. Browsers only get **presigned URLs** (upload: presigned PUT that
signs content type and size; download: presigned GET, ~1 h). Region default `us-east-1` (MinIO
ignores it; set the real one in the cloud, e.g. `ru-central1`).

| Bucket (env var) | Written by | Read by | Notes |
|---|---|---|---|
| `raw-uploads` (`S3_BUCKET_RAW`) | courier's browser/app (presigned PUT, ≤ 10 MB) | photo-verifier, courier-service (presigned GET) | delivery photos under `deliveries/{orderId}/...`; **event on put with prefix `deliveries/` → photo-verifier** |
| `processed-data` (`S3_BUCKET_PROCESSED`) | photo-verifier | (kept for audit) | verification results as JSON |
| `catalog-images` (`S3_BUCKET_IMAGES`) | owner's browser (presigned PUT, ≤ `IMAGE_MAX_BYTES` = 5 MB) into `incoming/`; restaurant-service copies to `images/` | browsers (presigned GET) | **lifecycle rule: delete `incoming/` after 1 day**; demo pictures under `seed/` (dev only) |

Things the cloud setup must provide:
- **Event trigger** on `raw-uploads` (object created, prefix `deliveries/`) → photo-verifier.
  Locally: MinIO webhook with a bearer token (`WEBHOOK_TOKEN`) and a retry queue.
- **CORS on the buckets.** Locally the presigned URLs go through the gateway (same origin, no
  CORS needed). In the cloud, `S3_PUBLIC_ENDPOINT` (e.g. `https://storage.yandexcloud.net`) makes
  browsers talk to storage directly, so `raw-uploads` and `catalog-images` need CORS allowing
  `PUT` and `GET` from the app's domain (header `Content-Type`).
- Two endpoints per service: `S3_ENDPOINT` (server-side) and `S3_PUBLIC_ENDPOINT` (put into the
  URLs browsers receive). In the cloud both can be the public storage endpoint.
- Credentials: a static key pair (`S3_ACCESS_KEY`, `S3_SECRET_KEY`) for a service account with
  access to these buckets (MinIO, Yandex). **On AWS leave both empty**: restaurant- and
  courier-service then use the AWS SDK's default credential chain, i.e. the pod's IAM role (EKS Pod
  Identity), and no key is stored anywhere (`S3Credentials`, since cloud Phase 4). The
  photo-verifier Lambda uses its execution role the same way (cloud Phase 7).

## 5. Gateway rules (nginx now → load balancer / API gateway later)

Files: `deploy/compose/gateway/default.conf.template`, `routes.inc.template`.

| Path | Goes to |
|---|---|
| `/api/restaurants`, `/api/admin/restaurant-audit` | restaurant-service |
| `/api/auth`, `/api/orders`, `/api/analytics`, `/api/support`, `/api/admin` | order-service |
| `/api/couriers`, `/api/deliveries`, `/api/routes`, `/api/geocode`, `/api/admin/deliveries` | courier-service (the last one is more specific than `/api/admin`: longest prefix wins) |
| `/raw-uploads/…`, `/catalog-images/…` | storage (local only; not needed when `S3_PUBLIC_ENDPOINT` is set) |
| `/internal/…`, `/actuator/…` | **blocked (404)**: internal service-to-service and probes only |
| `/health` | gateway's own health check |
| everything else | frontend (SPA; unknown paths fall back to `index.html`) |

Also done by the gateway, so the replacement must do it too (or keep nginx):
- **Rate limit on `POST /api/auth/login`: 30 per minute per IP** (burst 20) → 429.
- **Behind a load balancer** set `GATEWAY_TRUSTED_PROXIES` to its address range (AWS: the VPC CIDR):
  nginx then takes the client IP from `X-Forwarded-For` (`set_real_ip_from`). Default
  `127.0.0.1/32` = trust nobody. The access log has `clientIp`.
- `POST /api/support/messages` waits for the AI answer (up to ~20 s): keep the load balancer's backend timeout above 30 s (nginx default 60 s).
- **Rate limit on `POST /api/partner-requests` (public form): 10 per minute per IP** (burst 5) → 429. order-service adds a per-IP hourly count in the database. Both need the real client IP: the load balancer must pass it in `X-Forwarded-For` (order-service reads the last entry).
- Body size limits: 1 MB for the API; 10 MB for photo uploads; 5 MB for pictures.
- Generates `X-Request-Id` if missing (correlation id, passed through all services and logs).
- **HTTPS is required in production**: phones only allow location access over HTTPS. Locally
  there is an optional self-signed HTTPS listener (`scripts/dev-https.sh`).

## 6. Calls between services (private network)

| From → To | What for | Env var |
|---|---|---|
| order → restaurant | prices at order time, push token versions, push dish rating totals | `RESTAURANT_SERVICE_URL` |
| order → courier | create/update courier profiles; after an order starts cooking / is ready / is cancelled (start or stop offers; best effort, after commit) | `COURIER_SERVICE_URL` |
| courier → order | assign / unassign / reassign courier, set status (delivered), read order | `ORDER_SERVICE_URL` |
| photo-verifier → courier | save the verification result | `COURIER_SERVICE_URL` locally; on AWS a queue instead (SQS `damdi-photo-results`, courier-service long-polls it) |

- These use `/internal/**` endpoints with a 1-minute JWT of role `SERVICE`, signed with the same
  `JWT_SECRET`. They must be reachable service-to-service but **not from the internet**.
- Synchronous HTTP only; there is no message broker. If the called service is down, the
  operation fails with 503 and rolls back.

## 7. External APIs used at runtime

| API | Used by | Key? | Note for production |
|---|---|---|---|
| OpenStreetMap raster tiles (`tile.openstreetmap.org`) | browsers (map) | no | OSM's usage policy forbids heavy production use: switch to 2GIS tiles or a paid/own tile server (`MAP_PROVIDER`, `MAP_TILE_URL`) |
| OSRM public demo router (`router.project-osrm.org`) | courier-service (routes, ETA) | no | demo server, no SLA: use 2GIS routing (`ROUTING_PROVIDER=2gis` + `TWOGIS_API_KEY`) or self-host OSRM (`OSRM_URL`) |
| Nominatim (OSM geocoding) | courier-service (pin → street address) | no | ~1 request/s policy: use 2GIS (`GEOCODING_PROVIDER=2gis`) |
| 2GIS (tiles, routing, geocoding) | optional, all three above | `TWOGIS_API_KEY` | key stays server-side except tile URLs |
| Amazon Rekognition | photo-verifier on AWS (`VERIFIER_PROVIDER=rekognition`) | no (IAM role) | ~$0.001 per photo |
| Yandex Vision | photo-verifier (planned, not built) | yes | replaces the `mock` verifier |
| Google Gemini (`generativelanguage.googleapis.com`) | order-service, support chat (when `SUPPORT_ASSISTANT=gemini`) | `GEMINI_API_KEY` | order-service needs outbound HTTPS to Google. Data sent: chat messages and a short summary of the customer's own recent orders (no addresses, phones or names); mention it in the privacy policy. Paid per token: set a budget/quota in Google Cloud. Without a key use `demo` |

The services therefore need **outbound internet** (NAT) for routing/geocoding; browsers load tiles directly.

## 8. Configuration and secrets

All config is env vars (12-factor); the same images run everywhere. Full list with comments:
`deploy/compose/.env.example`.

**Secrets (put in a secret store, e.g. Lockbox):**
- `JWT_SECRET`: shared by all 3 services and photo-verifier; ≥ 32 bytes.
- `RESTAURANT_DB_PASSWORD`, `ORDER_DB_PASSWORD`, `COURIER_DB_PASSWORD` (+ the DB admin password).
- `S3_ACCESS_KEY`, `S3_SECRET_KEY` (not on AWS: IAM role instead).
- `WEBHOOK_TOKEN` (storage event → photo-verifier; in the cloud depends on how the trigger calls it).
- `TWOGIS_API_KEY` (if used); later the Vision key.
- `GEMINI_API_KEY` (only with `SUPPORT_ASSISTANT=gemini`; order-service refuses to start without it then).

**Plain settings:**
- `SPRING_PROFILES_ACTIVE`: must be `prod` in production.
- `DELIVERY_FEE_MINOR` (50000 = 500 ₸, flat), `MAX_DELIVERY_KM` (15).
- `PLATFORM_TIMEZONE` and `ANALYTICS_TIMEZONE` (`Asia/Almaty`).
- `LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES`.
- `PARTNER_REQUESTS_PER_HOUR`: public "add your restaurant" form, per IP (**5 in production**; the local compose default is 50 for automated tests).
- Support chat (order-service): `SUPPORT_ASSISTANT` (`demo`|`gemini`; local default `demo`), `GEMINI_MODEL` (`gemini-3.5-flash-lite`), optional `GEMINI_BASE_URL`.
- `IMAGE_MAX_BYTES`, bucket names, `S3_REGION`, `S3_PUBLIC_ENDPOINT`.
- Map and city: `MAP_*`, `CITY_NAME`, `ROUTING_PROVIDER`, `GEOCODING_PROVIDER`, `OSRM_URL`, `VERIFIER_PROVIDER`.
- Courier offers (courier-service, phase 5; not secrets): `DISPATCH_TRIGGER` (`PREPARING`|`READY`), `DISPATCH_OFFER_SECONDS` (45), `DISPATCH_TICK` (5s), `DISPATCH_LOCATION_MAX_AGE` (2m), `DISPATCH_JOB_ENABLED` (true; leave on in every replica).
- Service URLs: `*_SERVICE_URL`. Ports: `SERVER_PORT` (8080), `MANAGEMENT_PORT` (8081).

## 9. Health, logs, metrics

- Each Java service has a separate management port **8081**:
  - `/actuator/health/liveness` and `/actuator/health/readiness` for probes
  - `/actuator/prometheus` for metrics
- The gateway, frontend and photo-verifier have `/health`.
- Logs are JSON (ECS) on stdout, with the correlation id. They contain no personal data (ids only).
- Shutdown is graceful (`server.shutdown=graceful`). Java start-up takes about 20–60 s, so allow a start period on the probes.

## 10. Scaling notes (several replicas)

- **Services are stateless.** Any replica can serve any request.
- **Orders** use optimistic locking: concurrent changes get a 409 instead of being lost.
- **restaurant-service** keeps a small in-memory cache of presigned picture links per instance. It is harmless: each replica just signs its own links.
- **Flyway** is safe when several replicas start at once.
- **courier-service** runs a scheduled job (every `DISPATCH_TICK`) that passes run-out courier offers on. Every replica runs it; Postgres row locks (`FOR UPDATE SKIP LOCKED`) share the work, so nothing is done twice. No extra service, no leader election, no sticky sessions. Clocks: offer deadlines are compared with the service clock, so keep NTP on (managed platforms do).
- **The frontend** is static files plus `config.json`. It could move to static hosting with a CDN, but then `config.json` would have to be generated at deploy time.

## 11. What does not exist yet (to plan)

**Infrastructure and delivery (none of it is built):**
- CI/CD: images are built locally with `docker compose build`. A future CI needs Docker for the tests too: courier-service tests start a PostgreSQL container (Testcontainers, test scope only, not in the image).
- A container registry. Images are tagged `damdi/<service>:${IMAGE_TAG}`.
- Infrastructure as code (Terraform), or Kubernetes manifests or Helm charts.
- A domain name, a real TLS certificate, and DNS.
- Database backups and restore, and a monitoring or alerting setup.

**Product features not present:**
- No email, SMS or push notifications.
- No real payments (card is a demo).
- No WebSockets: the app polls every few seconds.

**Not chosen yet:**
- Cloud database migrations run from the services at startup. Running them as a separate job is an alternative, not decided.
- Where photo-verifier runs: as a Cloud Function, which needs a small adapter from the cloud event format to `handler.ts`, or as a container.

## 12. Local → cloud mapping (from `docs/architecture.md`)

| Local | Yandex Cloud option |
|---|---|
| nginx gateway | Application Load Balancer or API Gateway (or keep nginx as a container), same path rules |
| 3 Spring Boot containers | Serverless Containers or Managed Kubernetes, one image each |
| frontend container | Object Storage static website + CDN, or the same container |
| Postgres, 3 databases | Managed Service for PostgreSQL |
| MinIO + webhook | Object Storage + trigger |
| photo-verifier | Cloud Function (same handler) + Yandex Vision |
| `.env` | Lockbox secrets → env vars |
| JSON logs on stdout | Cloud Logging |
| `/actuator/prometheus` | Monitoring (Prometheus remote write) |
