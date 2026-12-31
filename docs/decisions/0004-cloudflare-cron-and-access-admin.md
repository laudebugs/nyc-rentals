# 0004: Run incremental ingestion on Cloudflare Cron and protect `/admin` with Cloudflare Access

- **Status:** Accepted (owner, 2026-12-31)
- **Date:** 2026-12-31
- **Plan:** [nyc-rentals-app.md](../plans/nyc-rentals-app.md), D12
- **Amended:** 2026-12-31. The HPD pipeline no longer works in resumable batches. Each daily run refreshes all 172,630 buildings, because the city can send its three datasets in one request each. See [hpd-full-refresh.md](../plans/hpd-full-refresh.md), D1.

## Context

NYC Rentals relies on public NYC datasets that change on different cadences (daily lotteries and re-rentals, weekly Citi Bike stations and HPD building records, monthly ACRIS deed filings). External CI runners add a separate billing and credential boundary. Exposing trigger endpoints on the public Worker without authentication would also let anonymous callers exhaust D1 writes and Worker quotas.

## Decision

1. **Run incremental ingestion on Cloudflare Workers Cron Triggers (`scheduled()`).** Configure a daily Cron Trigger (`0 7 * * *`) in `wrangler.jsonc`. Each pipeline executes bounded, resumable batches (storing cursor state in `ingestion_pipelines.cursor_json`) so runs stay within Cloudflare Workers CPU and subrequest limits.
2. **Track every pipeline and run in D1.** Add `migrations/0006_ingestion_runs.sql` with `ingestion_pipelines` (schedule, enabled flag, cursor, last status/duration/error) and `ingestion_runs` (trigger source, dry-run flag, row counts, duration, error message). Successful runs also update `data_sources` so public `/api/meta` freshness reflects live updates.
3. **Protect `/admin` and `/api/admin/*` with Cloudflare Access and Google authentication.**
   - In production, Cloudflare Access (configured in Cloudflare Zero Trust) gates `nyc-rentals.laudebugs.me/admin*` and `nyc-rentals.laudebugs.me/api/admin/*` behind Google authentication.
   - Inside the Worker (`src/worker/admin/access.ts`), verify the `Cf-Access-Jwt-Assertion` header (or `CF_Authorization` cookie) RS256 signature against `https://${CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs` and check `aud`, `iss`, `nbf`, and `exp` against `CF_ACCESS_AUD`.
   - Fail closed (`401`/`403`) on non-localhost hosts when `CF_ACCESS_TEAM_DOMAIN` or `CF_ACCESS_AUD` is unset. Allow a localhost dev fallback only for requests from `localhost` or `127.0.0.1` when `CF_ACCESS_AUD` is unset.

## Consequences

- **All runtime infrastructure stays on Cloudflare** (Workers + Cron Triggers + D1 + R2 + Cloudflare Access), with no external runner.
- Full-universe historical loads (172,630 PLUTO buildings, 142,968 StreetEasy monthly rows) remain offline scripts in `scripts/ingest/`. Ongoing incremental refreshes run on Cloudflare and report their status on `/admin`.
- Production `/admin` requires setting `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` on the Worker and creating the Access application in Cloudflare Zero Trust (matching the existing `taji-studios` Google authentication setup).
