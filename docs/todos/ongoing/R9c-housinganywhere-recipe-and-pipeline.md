# R9c: Add HousingAnywhere NYC declarative recipe and Cloudflare Cron pipeline

| Field | Value |
|---|---|
| ID | `R9c` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10, D12 |
| Depends on | R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9c-housinganywhere-recipe-pipeline` |
| PR title | `feat(ingest): add housinganywhere nyc recipe and cloudflare cron pipeline` |
| Size | M |
| PR | — |

## Goal

Collect live NYC rental listings (including forward-dated availability and USD pricing) from HousingAnywhere via a reusable declarative site recipe (`recipes/housinganywhere-nyc/`) and a daily Cloudflare Workers Cron pipeline visible on `/admin`.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D10 stores repeatable rental sources as declarative JSON bundles under `recipes/<site-id>/`; D12 runs incremental public-API refreshes on Cloudflare Workers Cron Triggers.
- HousingAnywhere's NYC search page (`https://housinganywhere.com/s/New-York--United-States`) embeds `window.__PRELOADED_CONFIG__.typesense` (`host`, `collection`, and public read-only `apiKey`), which powers `POST https://typesense.hainternal.dev/multi_search?use_cache=true`.

## Scope

**In scope:**
- `recipes/housinganywhere-nyc/`: `recipe.json` (2-step `bootstrap` + `typesense_multi_search` transport, pagination, NYC bounding-box filter, `responseMap`), `openapi.json`, and sanitized fixtures (`bootstrap.html`, `page-1.json`).
- Extend `scripts/recipes/run-recipe.mjs` to support `bootstrap` + `typesense_multi_search` transport in both `--fixture` and `--live` modes (plus USD price extraction and forward-dated `availableDate`).
- `migrations/0008_housinganywhere_pipeline.sql`: seed `housinganywhere-nyc` into `ingestion_pipelines` (daily cadence).
- `src/worker/ingest/pipelines.ts`: add `housinganywhere-nyc` resumable Worker pipeline handler that bootstraps Typesense config, fetches bounded pages (`per_page: 100`), normalizes USD prices (`pricingValues.flat` / `pricingValues.monthly`), forward-dated `available_date`, utilities/stay notes, and upserts into `listings` via `db.batch()`.
- Unit and integration tests in `test/recipes/run-recipe.test.mjs` and `test/worker/admin-ingest.test.ts`.

**Out of scope:**
- Hardcoding any rotating API key or collection name in source code.
- Geocoding or fuzzy-matching HousingAnywhere street names to PLUTO BBLs (listings are stored with `bbl = NULL` for `/api/listings/area` and advance move-in planning).

## Target files

| File | Change |
|---|---|
| `recipes/housinganywhere-nyc/recipe.json` | (new) declarative recipe bundle for HousingAnywhere NYC |
| `recipes/housinganywhere-nyc/openapi.json` | (new) OpenAPI contract for Typesense multi_search |
| `recipes/housinganywhere-nyc/fixtures/bootstrap.html` | (new) sanitized HTML fixture with `__PRELOADED_CONFIG__` |
| `recipes/housinganywhere-nyc/fixtures/page-1.json` | (new) sanitized Typesense response fixture |
| `scripts/recipes/run-recipe.mjs` | (edit) add `bootstrap` + `typesense_multi_search` transport and HousingAnywhere normalization |
| `migrations/0008_housinganywhere_pipeline.sql` | (new) seed `housinganywhere-nyc` in `ingestion_pipelines` |
| `src/worker/ingest/pipelines.ts` | (edit) add `housinganywhere-nyc` pipeline handler |
| `test/recipes/run-recipe.test.mjs` | (edit) add fixture and live mocked-fetch tests for `housinganywhere-nyc` |
| `test/worker/admin-ingest.test.ts` | (edit) add `housinganywhere-nyc` Cron and upsert assertions |

## Steps

- [ ] Add `recipes/housinganywhere-nyc/` (`recipe.json`, `openapi.json`, fixtures) and extend `scripts/recipes/run-recipe.mjs`.
- [ ] Add `migrations/0008_housinganywhere_pipeline.sql` and `runHousingAnywhereNyc` in `src/worker/ingest/pipelines.ts`.
- [ ] Add tests in `test/recipes/run-recipe.test.mjs` and `test/worker/admin-ingest.test.ts`, and verify `make check` + `vitest`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `minPrice` in EUR vs `pricingValues` in USD | Uses USD from `pricingValues.flat` or min of `pricingValues.monthly`, never EUR |
| `bookableDateFromStart` is `0001-01-01T00:00:00Z` | Sets `available_immediate = 1` and `available_date = NULL` |
| `bookableDateFromStart` is a future ISO date | Sets `available_immediate = 0` and `available_date = YYYY-MM-DD` |
| Bogus `facility_total_size` (e.g., 75 or 89,825 sqft) | Drops out-of-range sqft (`NULL`) instead of storing junk |
| Bootstrap HTML missing `__PRELOADED_CONFIG__` | Fails cleanly with a descriptive error (isolated by Cron runner) |

## Acceptance criteria

- `node scripts/recipes/run-recipe.mjs --fixture housinganywhere-nyc` outputs normalized USD listings with forward-dated availability.
- `housinganywhere-nyc` runs via Cloudflare Cron and `/admin` (`Run now` / `Dry run`), persists its page cursor, and upserts into `listings` + `data_sources`.

## Tests

- Vitest tests for `housinganywhere-nyc` fixture replay, mocked live bootstrap + Typesense pagination, USD pricing, forward-dated availability, bogus sqft rejection, and Worker D1 upserts.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (mention `recipes/housinganywhere-nyc/` under D10/D12).

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
