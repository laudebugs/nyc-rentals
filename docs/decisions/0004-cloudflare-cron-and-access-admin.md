# ADR 0004: Cloudflare Cron Ingestion Pipelines and Access-Protected Admin

- **Status:** Accepted
- **Date:** 2026-12-31
- **Context:** [nyc-rentals-app.md](../plans/nyc-rentals-app.md) (D12)

## Context

NYC Rentals relies on public NYC housing and transit feeds (NYCHDC re-rentals, Housing Connect lotteries, HPD building records, ACRIS deeds, and Citi Bike GBFS) that change daily or monthly. Running refreshes via external CI introduces an extra billing and credential boundary, while exposing trigger endpoints on the public Worker without strong authentication would allow anonymous abuse of D1 writes and Worker quotas.

## Decision

1. **Run public-API refreshes on Cloudflare Workers Cron Triggers (`scheduled()`).**
   - `wrangler.jsonc` configures a daily cron trigger (`0 7 * * *` UTC).
   - Each pipeline executes bounded, resumable batches (storing cursor state in `ingestion_pipelines.cursor_json`) so runs stay well within Cloudflare Workers CPU and subrequest limits.
   - Every run (cron or manual) logs start/end timestamps, duration, fetched/upserted/skipped counts, and error details into `ingestion_runs`, and updates `data_sources.retrieved_on`.

2. **Protect `/admin` and `/api/admin/*` with Cloudflare Access (Google authentication) plus Worker-side JWT verification.**
   - In production, Cloudflare Zero Trust gates `nyc-rentals.laudebugs.me/admin*` and `nyc-rentals.laudebugs.me/api/admin/*` behind Google authentication.
   - As defense-in-depth, `src/worker/admin/access.ts` verifies the `Cf-Access-Jwt-Assertion` RS256 signature against `https://<CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` and checks `aud === CF_ACCESS_AUD` and `exp`.
   - Requests without a valid Access JWT receive `401` or `403` everywhere except explicit localhost development when `CF_ACCESS_AUD` is unset.

## Consequences

- Data refreshes stay 100% on Cloudflare alongside the app, D1, and R2 with zero external runner dependency.
- Full-universe historical loads (172,630 PLUTO buildings, 143k StreetEasy monthly rows) remain offline scripts in `scripts/ingest/`, while ongoing incremental refreshes run automatically on Cloudflare and are observable from `/admin`.
