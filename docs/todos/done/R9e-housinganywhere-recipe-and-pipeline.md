# R9e: Add HousingAnywhere NYC declarative recipe and Cloudflare Cron pipeline

| Field | Value |
|---|---|
| ID | `R9e` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10, D12 |
| Depends on | R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9c-housinganywhere-recipe-pipeline` |
| PR title | `feat(ingest): add housinganywhere nyc recipe and cloudflare cron pipeline` |
| Size | M |
| PR | #25 |

## Goal

Collect live NYC rental listings (including forward-dated availability and USD pricing) from HousingAnywhere via a reusable declarative site recipe (`recipes/housinganywhere-nyc/`) and a daily Cloudflare Workers Cron pipeline visible on `/admin`.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D10 stores repeatable rental sources as declarative JSON bundles under `recipes/<site-id>/`; D12 runs incremental public-API refreshes on Cloudflare Workers Cron Triggers.
- HousingAnywhere's NYC search page (`https://housinganywhere.com/s/New-York--United-States`) embeds `window.__PRELOADED_CONFIG__.typesense` (`host`, `collection`, and public read-only `apiKey`), which powers `POST https://typesense.hainternal.dev/multi_search?use_cache=true`.

## Scope

**In scope:**
- `recipes/housinganywhere-nyc/`: add `openapi.json`, sanitized fixtures (`bootstrap.html`, `page-1.json`), and `recipe.json` (two-step `bootstrap` + `typesense_multi_search` transport, pagination, NYC bounding-box filter, and `responseMap`).
- `scripts/recipes/run-recipe.mjs`: add `bootstrap` + `typesense_multi_search` support in `--fixture` and `--live` modes, along with USD price extraction and forward-dated `availableDate`.
- `migrations/0008_housinganywhere_pipeline.sql`: seed `housinganywhere-nyc` into `ingestion_pipelines` (daily cadence).
- `src/worker/ingest/housinganywhere.ts`, `pipeline-helpers.ts`, and `pipelines.ts`: add a resumable `housinganywhere-nyc` pipeline handler. It bootstraps Typesense config, fetches bounded pages (`per_page: 100`), normalizes USD prices (`pricingValues.flat` or `pricingValues.monthly`), forward-dated `available_date`, and utilities/stay notes, and upserts into `listings` via `db.batch()`.
- Unit and integration tests in `test/recipes/run-recipe.test.mjs` and `test/worker/admin-ingest.test.ts`.

**Out of scope:**
- Hardcoding any rotating API key or collection name in source code.
- Geocoding or fuzzy-matching HousingAnywhere street names to PLUTO BBLs (store listings with `bbl = NULL` for `/api/listings/area` and advance move-in planning).

## Target files

| File | Change |
|---|---|
| `recipes/housinganywhere-nyc/recipe.json` | (new) declarative recipe bundle for HousingAnywhere NYC |
| `recipes/housinganywhere-nyc/openapi.json` | (new) OpenAPI contract for Typesense multi_search |
| `recipes/housinganywhere-nyc/fixtures/bootstrap.html` | (new) sanitized HTML fixture with `__PRELOADED_CONFIG__` |
| `recipes/housinganywhere-nyc/fixtures/page-1.json` | (new) sanitized Typesense response fixture |
| `scripts/recipes/run-recipe.mjs` | (edit) add `bootstrap` + `typesense_multi_search` transport and HousingAnywhere normalization |
| `migrations/0008_housinganywhere_pipeline.sql` | (new) seed `housinganywhere-nyc` in `ingestion_pipelines` |
| `src/worker/ingest/housinganywhere.ts` | (new) resumable HousingAnywhere NYC Worker pipeline handler |
| `src/worker/ingest/pipeline-helpers.ts` | (new) shared pipeline handler types |
| `src/worker/ingest/pipelines.ts` | (edit) register `housinganywhere-nyc` handler |
| `test/recipes/run-recipe.test.mjs` | (edit) add fixture and live mocked-fetch tests for `housinganywhere-nyc` |
| `test/worker/admin-ingest.test.ts` | (edit) add `housinganywhere-nyc` Cron and upsert assertions |

## Steps

- [x] Add `recipes/housinganywhere-nyc/` (`recipe.json`, `openapi.json`, fixtures) and extend `scripts/recipes/run-recipe.mjs`.
- [x] Add `migrations/0008_housinganywhere_pipeline.sql`, `src/worker/ingest/housinganywhere.ts`, and `src/worker/ingest/pipeline-helpers.ts`.
- [x] Add tests in `test/recipes/run-recipe.test.mjs` and `test/worker/admin-ingest.test.ts`, and verify `make check` + `vitest`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `minPrice` in EUR vs `pricingValues` in USD | Uses USD from `pricingValues.flat` or min of `pricingValues.monthly`, never EUR |
| `bookableDateFromStart` is `0001-01-01T00:00:00Z` | Sets `available_immediate = 1` and `available_date = NULL` |
| `bookableDateFromStart` is a future ISO date | Sets `available_immediate = 0` and `available_date = YYYY-MM-DD` |
| Out-of-range `facility_total_size` (e.g., 75 or 89,825 sqft) | Stores `NULL` instead of an out-of-range sqft value |
| Bootstrap HTML missing `__PRELOADED_CONFIG__` | Fails cleanly with a descriptive error (isolated by Cron runner) |

## Acceptance criteria

- `node scripts/recipes/run-recipe.mjs --fixture housinganywhere-nyc` outputs normalized USD listings with forward-dated availability.
- `housinganywhere-nyc` runs via Cloudflare Cron and `/admin` (`Run now` / `Dry run`), persists its page cursor, and upserts into `listings` + `data_sources`.

## Tests

- Vitest tests for `housinganywhere-nyc` fixture replay, mocked multi-page Typesense pagination, USD pricing, forward-dated availability, out-of-range sqft rejection, SSRF host validation, and Worker D1 upserts.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (mention `recipes/housinganywhere-nyc/` under D10/D12).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **Declarative recipe (`recipes/housinganywhere-nyc/`, `scripts/recipes/run-recipe.mjs`):** Added `recipe.json`, `openapi.json`, and sanitized fixtures, and extended `run-recipe.mjs` with `bootstrap` + `typesense_multi_search` transport (HTTPS host allowlist validation, 15s fetch timeouts, USD pricing from `pricingValues`, Go zero-time availability sentinel, and bounded `sqft`).
- **Cloudflare Cron pipeline (`migrations/0008_housinganywhere_pipeline.sql`, `src/worker/ingest/housinganywhere.ts`, `pipeline-helpers.ts`, `pipelines.ts`):** Seeded `housinganywhere-nyc` (daily) and implemented resumable page-cursor sync into `listings` and `data_sources` with SSRF host validation and safe `housinganywhere.com` URL checks.
- **Verification:** `make check` and all 256 Vitest tests across 18 files pass.
