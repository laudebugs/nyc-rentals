# R9b: Build /admin ingestion monitoring dashboard UI

| Field | Value |
|---|---|
| ID | `R9b` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9b-admin-monitoring-dashboard` |
| PR title | `feat(web): add /admin ingestion pipeline monitoring dashboard` |
| Size | M |
| PR | #22 |

## Goal

Build the `/admin` monitoring dashboard behind Cloudflare Access (Google authentication) so the owner can inspect data freshness, review run history and errors, toggle schedules, and trigger dry-run or live runs.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D12.
- [0004-cloudflare-cron-and-access-admin.md](../../decisions/0004-cloudflare-cron-and-access-admin.md): Cloudflare Access protects `/admin` and `/api/admin/*`.

## Scope

**In scope:**
- Route `src/routes/admin.tsx` and page `src/web/pages/AdminPage.tsx` built with the repository's shared component library (`AppPage`, `PageHead`, `FactStrip`, `Notice`, `Button`, `Chips`, `BusyLine`, `Tag`, `Toast`).
- Pipeline status table showing schedule and last-run columns (cadence, status, run time, duration, upserted count, next due) alongside Enable/Disable, Dry run, and Run now controls.
- Dataset freshness table sourced from `data_sources` (`/api/admin/overview`).
- Recent run history table with status filter (`all` / `succeeded` / `failed` / `dry_run`) and expandable error messages.
- Banner showing the signed-in operator's email (from the Cloudflare Access email claim) and an unauthorized state when no Access JWT is present.

**Out of scope:**
- Direct D1 record editing from the browser.
- User management (handled in Cloudflare Zero Trust).

## Target files

| File | Change |
|---|---|
| `src/routes/admin.tsx` | (new) TanStack Router `/admin` route |
| `src/web/pages/AdminPage.tsx` | (new) admin monitoring dashboard page |
| `src/web/admin/useAdminOverview.ts` | (new) data loading and mutation hook with AbortController |
| `src/web/admin/format.ts` | (new) pure formatting/health helpers for pipeline status and durations |
| `src/styles/admin.css` | (new) admin dashboard layout styles using existing tokens |
| `test/web/admin-dashboard.test.ts` | (new) unit tests for admin health/freshness formatting helpers |

## Steps

- [x] Build `src/web/admin/format.ts`, `src/web/admin/useAdminOverview.ts`, and `src/web/pages/AdminPage.tsx` using shared components.
- [x] Mount `/admin` in `src/routes/admin.tsx` and import `src/styles/admin.css` in `src/styles/app.css`.
- [x] Add unit tests and verify `make check` and `pnpm exec vitest run`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `/api/admin/overview` returns `401` or `403` | Shows an Access authentication notice without crashing |
| Pipeline run fails on Run now | Shows error toast and refreshes run history with error details |
| Zero runs recorded yet | Shows empty-state guidance with working Run now / Dry run controls |

## Acceptance criteria

- `/admin` renders pipeline health, dataset freshness, and run history using the repo's design tokens and shared components.
- Triggering Run now, Dry run, or Enable/Disable updates state and refreshes the dashboard.

## Tests

- Vitest tests for pipeline health classification, duration/staleness formatting, and run filtering.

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

- **Admin route & page (`src/routes/admin.tsx`, `src/web/pages/AdminPage.tsx`, `src/web/admin/useAdminOverview.ts`, `src/web/admin/format.ts`, `src/styles/admin.css`):** Built `/admin` with `AppPage`, `PageHead`, `FactStrip`, `SectionHead`, `Notice`, `Button`, `Chips`, `BusyLine`, `Tag`, `Icon`, and `Toast` using `tokens.css` variables.
- **Dashboard capabilities:** Displays signed-in Cloudflare Access operator identity (with `401`/`403` unauthorized state), summary metrics, scheduled pipeline table (cadence, health tag, last run, duration, upserted count, next due, Run now, Dry run, Disable/Enable), filterable recent runs table with polite live-region count announcements and expandable error details, and `data_sources` dataset freshness table.
- **Verification:** `make check` and `pnpm exec vitest run` green (233 tests across 17 files).
