# R9a: Build Cloudflare Cron ingestion pipelines and Access-protected Admin API

| Field | Value |
|---|---|
| ID | `R9a` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R5 |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9a-cloudflare-ingestion-pipelines` |
| PR title | `feat(ingest): add cloudflare cron ingestion pipelines and access-guarded admin api` |
| Size | M |
| PR | #21 |

## Goal

Run live public-API data refreshes directly on Cloudflare Workers via Cron Triggers (`scheduled()`), log every run and cursor in D1, and expose Cloudflare Access-protected `/api/admin/*` endpoints for monitoring and manual triggers.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D12 moves ongoing public-API refreshes onto Cloudflare Workers Cron Triggers with an `/admin` dashboard protected by Cloudflare Access (Google authentication).
- [0004-cloudflare-cron-and-access-admin.md](../../decisions/0004-cloudflare-cron-and-access-admin.md): documents Cloudflare Access JWT verification, resumable Worker-safe pipelines, and the localhost dev fallback.

## Scope

**In scope:**
- D1 migration `migrations/0006_ingestion_runs.sql`: `ingestion_pipelines` (pipeline metadata, cadence, enabled flag, cursor JSON, last run status/time, next due time) and `ingestion_runs` (per-run trigger, status, duration, fetched/upserted/skipped counts, error message, summary meta).
- `wrangler.jsonc`: add `triggers.crons` (`["0 7 * * *"]`) so Cloudflare runs due pipelines daily.
- `src/worker/admin/access.ts`: verifies Cloudflare Access `Cf-Access-Jwt-Assertion` (RS256 against `https://<CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` plus `aud`, `iss`, `nbf`, and `exp` checks), with a localhost dev fallback when Access env vars are unset.
- `src/worker/ingest/`: Worker-safe resumable pipeline runner (`runner.ts`) and five keyless public-API pipelines (`nychdc-rerentals`, `housing-connect-lotteries`, `citibike-stations`, `hpd-building-record`, `acris-recent-deeds`).
- `src/worker/api/admin.ts`: Access-protected `/api/admin/overview`, `/api/admin/pipelines`, `/api/admin/pipelines/:id/run` (`POST`, supports `dryRun`), `/api/admin/pipelines/:id` (`PATCH` enable/disable), and `/api/admin/runs`.
- `src/server.ts`: mount `scheduled(controller, env, ctx)` handler to run due enabled pipelines.
- Shared admin types in `src/shared/types.ts` and SQLite-backed + mocked-fetch Vitest tests in `test/worker/admin-ingest.test.ts`.

**Out of scope:**
- `/admin` React UI (`R9b`) and creating Access policies in the Cloudflare Zero Trust dashboard.

## Target files

| File | Change |
|---|---|
| `migrations/0006_ingestion_runs.sql` | (new) pipeline state and run-log tables |
| `wrangler.jsonc` | (edit) add daily `triggers.crons` |
| `src/worker/admin/access.ts` | (new) Cloudflare Access JWT verifier with localhost dev fallback |
| `src/worker/ingest/runner.ts` | (new) D1-logged pipeline runner and cron scheduler |
| `src/worker/ingest/pipelines.ts` | (new) five keyless NYC public-API pipelines |
| `src/worker/api/admin.ts` | (new) Access-protected `/api/admin/*` endpoints |
| `src/worker/api-router.ts` | (edit) wire `/api/admin/*` routes |
| `src/server.ts` | (edit) add `scheduled()` Cron handler |
| `src/shared/types.ts` | (edit) add admin pipeline and run-log types |
| `test/worker/admin-ingest.test.ts` | (new) Access auth, runner, cron, and pipeline tests |

## Steps

- [x] Add `migrations/0006_ingestion_runs.sql`, ADR `0004`, and `triggers.crons` in `wrangler.jsonc`.
- [x] Implement `src/worker/admin/access.ts` with RS256 JWKS verification and localhost dev fallback.
- [x] Implement `src/worker/ingest/pipelines.ts` and `runner.ts`, plus `scheduled()` in `src/server.ts`.
- [x] Implement `src/worker/api/admin.ts`, wire in `api-router.ts`, and add Vitest tests.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Request to `/api/admin/*` on non-localhost without `Cf-Access-Jwt-Assertion` | `401 Unauthorized` |
| Request with invalid/expired Access JWT or wrong `aud` | `403 Forbidden` |
| Pipeline run fails mid-fetch | `ingestion_runs.status = 'failed'`, `error_message` stored, other pipelines still run |
| `POST /api/admin/pipelines/:id/run` with `{ "dryRun": true }` | Fetches and parses records without mutating target data tables |
| Disabled pipeline during Cron trigger | Skipped without creating a run |

## Acceptance criteria

- All `/api/admin/*` routes enforce Cloudflare Access verification in production and return structured JSON.
- `scheduled()` runs due enabled pipelines, records every run in `ingestion_runs`, and updates `data_sources`.

## Tests

- Vitest suite covering Access auth (missing header, bad JWT, valid RS256 JWT, localhost dev fallback), all 5 live pipeline transforms, dry-run mode, failure isolation, enable/disable toggle, and cron due-pipeline selection.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **D1 schema (`migrations/0006_ingestion_runs.sql`):** Added `ingestion_pipelines` (seeded with 5 pipelines: `nychdc-rerentals`, `housing-connect-lotteries`, `citibike-stations`, `hpd-building-record`, `acris-recent-deeds`) and `ingestion_runs`.
- **Cloudflare Access verification (`src/worker/admin/access.ts`):** Verifies RS256 `Cf-Access-Jwt-Assertion` / `CF_Authorization` tokens against cached JWKS (`iss`, `aud`, `nbf`, `exp`, one-shot JWKS rotation refresh, 5s timeout, malformed signature 403 handling); fails closed on non-localhost hosts and allows localhost dev fallback only when Access env vars are unset.
- **Resumable Worker pipelines (`src/worker/ingest/pipelines.ts`, `runner.ts`, `src/server.ts`, `wrangler.jsonc`):** Mounted daily Cron Trigger (`0 7 * * *`) with per-pipeline failure isolation, `db.batch()` chunking, Socrata `URLSearchParams` encoding, 15s fetch timeouts, dry-run non-mutation, and D1 cursor persistence across all 5 public-API pipelines (including BBL-batched HPD violations + 12-month heat complaints + latest bedbugs and timestamp-cursor ACRIS deeds).
- **Admin API (`src/worker/api/admin.ts`, `src/worker/api-router.ts`):** Added Access-guarded `/api/admin/overview`, `/api/admin/pipelines`, `/api/admin/pipelines/:id/run`, `/api/admin/pipelines/:id`, and `/api/admin/runs` with cross-site mutation guard.
- **Verification:** `make check` and `pnpm exec vitest run` green (all 5 pipeline transforms, Access JWT edge cases, Cron failure isolation, and `/api/admin/*` routes covered).
