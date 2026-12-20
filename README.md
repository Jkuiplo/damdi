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

## Localization

Compose reads these settings from `deploy/compose/.env`. Recreate the affected containers after changes.

| Variable | Default | Use |
|---|---|---|
| `SUPPORTED_LANGUAGES` | `ru,kk,en` | Comma-separated lowercase language codes shared by the web app, order-service and restaurant-service |
| `DEFAULT_LANGUAGE` | `ru` | UI fallback and source language for existing rows at migration and new rows on insert |
| `TRANSLATION_PROVIDER` | `none` | Serve saved translations. Use `demo` for simulated suffixes or `yandex` for paid translation |
| `TRANSLATION_FIELDS_PER_MINUTE` | `60` | Per-restaurant limit across replicas, including later job attempts |
| `TRANSLATION_DEMO_FAIL` | `false` | Simulate a provider outage in demo mode |
| `YANDEX_TRANSLATE_API_KEY` | empty | Yandex Cloud service account API key with the `ai.translate.user` role |
| `YANDEX_FOLDER_ID` | empty | Yandex Cloud folder ID for translation |

No key is needed locally. For real translation, set the following in the ignored Compose environment file.
Keep the key in restaurant-service only. Missing credentials disable automatic translation with one warning.

```dotenv
TRANSLATION_PROVIDER=yandex
YANDEX_TRANSLATE_API_KEY=<service account API key>
YANDEX_FOLDER_ID=<folder ID>
```

Choose the correct source language **before migration**. The dev catalogue uses Russian sources and V7 supplies Kazakh and English from `deploy/catalog-data/translations.json`. New content falls back to its source until translated manually or by an enabled provider.
Existing text stays untouched. A real provider may bill for the entire missing catalogue on startup.
Use separate development and production databases. Demo translations already marked OK are retained
if you change providers. See [Yandex Translate](https://yandex.cloud/en/docs/translate/api-ref/Translation/translate).

1. Sign in as owner. Open Restaurant or Menu and edit an existing category or dish. Create new entries in the source language first.
2. Select KK, type a translation and save. Change the original and check the review notice. Reset to auto explicitly to discard a manual override.
3. As admin, open Restaurants and select the same restaurant. Its details and menu tabs share these controls.
4. As customer, choose KK in the header. The menu uses the saved text and historical orders keep their snapshots.

To add a language, copy `frontend/src/locales/en.json` to `<code>.json`, translate its values,
add the code to `SUPPORTED_LANGUAGES` and rebuild the frontend. Run `cd frontend && npm test`
for the missing-key report. The localization browser test also supports manual and failure runs.
Start the stack with the chosen environment and pass the same flag to Playwright, for example
`cd e2e && TRANSLATION_PROVIDER=none npx playwright test localization`.
