# Dämdi

Food delivery platform: customers order from restaurants, kitchens work a live queue,
couriers deliver with live tracking and a verified photo, owners see analytics,
admins run the whole platform.

```bash
cp deploy/compose/.env.example deploy/compose/.env    # local demo values, edit if you like
docker compose -f deploy/compose/docker-compose.yml up -d --build
open http://localhost:8080                            # demo accounts: see the login page
./scripts/smoke-test.sh                               # end-to-end check, ~10 s
./scripts/test-all.sh --e2e                           # every test suite (see docs/README.md#tests)
./scripts/reset-demo.sh                               # back to the demo data
./scripts/dev-https.sh                                # optional: HTTPS on :8443 for phones (location)
```

| What | Where |
|---|---|
| How to run, demo script, configuration | [docs/README.md](docs/README.md) |
| Architecture and the reasons behind it | [docs/architecture.md](docs/architecture.md) |
| API overview (Swagger per service) | [docs/api.md](docs/api.md) |
| Cloud deployment (AWS, then Yandex Cloud) | [docs/cloud/README.md](docs/cloud/README.md) |

Stack: Java 21 / Spring Boot 4 (3 services) · PostgreSQL 17 + Flyway · S3 API (MinIO locally) ·
Node 24 photo-verifier function · React 19 + TypeScript + Vite + Tailwind · MapLibre · nginx gateway.
