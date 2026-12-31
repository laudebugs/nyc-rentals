# R9a: Build Cloudflare Cron ingestion pipelines and Access-protected Admin API

| Field | Value |
|---|---|
| ID | `R9a` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R5 |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9a-cloudflare-ingestion-pipelines` |
| PR title | `feat(ingest): add cloudflare cron ingestion pipelines and access-guarded admin api` |
| Size | M |
| PR | — |

## Goal

Run live public-API data refreshes directly on Cloudflare Workers via Cron Triggers (`scheduled()`), log every run and cursor in D1, and expose Cloudflare Access-protected `/api/admin/*` endpoints for monitoring and manual triggers.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D12 moves ongoing public-API refreshes onto Cloudflare Workers Cron Triggers with an `/admin` dashboard protected by Cloudflare Access (Google auth).
- [0004-cloudflare-cron-and-access-admin.md](../../decisions/0004-cloudflare-cron-and-access-admin.md): documents Cloudflare Access JWT verification, resumable Worker-safe pipelines, and local dev bypass rules.

## Scope

**In scope:**
- D1 migration `migrations/0006_ingestion_runs.sql`: `ingestion_pipelines` (pipeline metadata, cadence, enabled flag, cursor JSON, last run status/time, next due time) and `ingestion_runs` (per-run trigger, status, duration, fetched/upserted/skipped counts, error message, summary meta).
- `wrangler.jsonc`: add `triggers.crons` (`["0 7 * * *"]`) so Cloudflare runs due pipelines daily.
- `src/worker/admin/access.ts`: verifies Cloudflare Access `Cf-Access-Jwt-Assertion` (RS256 against `https://<CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` + `CF_ACCESS_AUD` audience check), with explicit localhost-only fallback when Access env vars are unset in local dev.
- `src/worker/ingest/`: Worker-safe resumable pipeline runner (`runner.ts`) and 5 live keyless public-API pipelines (`nychdc-rerentals`, `housing-connect-lotteries`, `citibike-stations`, `hpd-building-record`, `acris-recent-deeds`).
- `src/worker/api/admin.ts`: Access-protected `/api/admin/overview`, `/api/admin/pipelines`, `/api/admin/pipelines/:id/run` (`POST`, supports `dryRun`), `/api/admin/pipelines/:id` (`PATCH` enable/disable), and `/api/admin/runs`.
- `src/server.ts`: mount `scheduled(controller, env, ctx)` handler to run due enabled pipelines.
- Shared admin types in `src/shared/types.ts` and SQLite-backed + mocked-fetch Vitest tests in `test/worker/admin-ingest.test.ts`.

**Out of scope:**
- `/admin` React UI (`R9b`), remote Cloudflare Access dashboard policy creation (configured in Cloudflare Zero Trust).

## Target files

| File | Change |
|---|---|
| `migrations/0006_ingestion_runs.sql` | (new) pipeline state and run-log tables |
| `wrangler.jsonc` | (edit) add daily `triggers.crons` |
| `src/worker/admin/access.ts` | (new) Cloudflare Access JWT verifier with localhost dev fallback |
| `src/worker/ingest/runner.ts` | (new) D1-logged pipeline runner and cron scheduler |
| `src/worker/ingest/pipelines.ts` | (new) live keyless NYC public-API pipelines |
| `src/worker/api/admin.ts` | (new) Access-protected `/api/admin/*` endpoints |
| `src/worker/api-router.ts` | (edit) wire `/api/admin/*` routes |
| `src/server.ts` | (edit) add `scheduled()` Cron handler |
| `src/shared/types.ts` | (edit) add admin pipeline and run-log types |
| `test/worker/admin-ingest.test.ts` | (new) Access auth, runner, cron, and pipeline tests |

## Steps

- [ ] Add `migrations/0006_ingestion_runs.sql`, ADR `0004`, and `triggers.crons` in `wrangler.jsonc`.
- [ ] Implement `src/worker/admin/access.ts` with RS256 JWKS verification and localhost-only dev fallback.
- [ ] Implement `src/worker/ingest/pipelines.ts` and `runner.ts`, plus `scheduled()` in `src/server.ts`.
- [ ] Implement `src/worker/api/admin.ts`, wire in `api-router.ts`, and add comprehensive Vitest tests.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
