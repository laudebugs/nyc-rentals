# R9b: Build /admin ingestion monitoring dashboard UI

| Field | Value |
|---|---|
| ID | `R9b` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9b-admin-monitoring-dashboard` |
| PR title | `feat(web): add /admin ingestion pipeline monitoring dashboard` |
| Size | M |
| PR | — |

## Goal

Build the `/admin` monitoring dashboard behind Cloudflare Access (Google authentication) so the owner can inspect data freshness, review run history and errors, toggle schedules, and trigger dry-run or live runs.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D12.
- [0004-cloudflare-cron-and-access-admin.md](../../decisions/0004-cloudflare-cron-and-access-admin.md): Cloudflare Access protects `/admin` and `/api/admin/*`.

## Scope

**In scope:**
- Route `src/routes/admin.tsx` and page `src/web/pages/AdminPage.tsx` built with the repository's shared component library (`AppPage`, `PageHead`, `FactStrip`, `Notice`, `Button`, `Chips`, `BusyLine`, `Toast`).
- Pipeline status table showing schedule and last-run columns (cadence, status, run time, duration, upserted count, next due) alongside Enable/Disable, Dry Run, and Run Now controls.
- Dataset freshness table sourced from `data_sources` (`/api/admin/overview`).
- Recent run history table with status filter (`all` / `succeeded` / `failed`) and expandable error messages.
- Banner showing the signed-in operator's email (from the Cloudflare Access email claim) and an unauthorized state when no Access JWT is present.

**Out of scope:**
- Direct D1 record editing from the browser and user management (handled in Cloudflare Zero Trust).

## Target files

| File | Change |
|---|---|
| `src/routes/admin.tsx` | (new) TanStack Router `/admin` route |
| `src/web/pages/AdminPage.tsx` | (new) admin monitoring dashboard page |
| `src/web/admin/format.ts` | (new) pure formatting/health helpers for pipeline status and durations |
| `src/styles/admin.css` | (new) admin dashboard layout styles using existing tokens |
| `test/web/admin-dashboard.test.ts` | (new) unit tests for admin health/freshness formatting helpers |

## Steps

- [ ] Build `src/web/admin/format.ts` and `src/web/pages/AdminPage.tsx` using shared components.
- [ ] Mount `/admin` in `src/routes/admin.tsx` and import `src/styles/admin.css` in `src/styles/app.css`.
- [ ] Add unit tests and verify `make check`, `make test`, and live local render.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `/api/admin/overview` returns `401` or `403` | Shows an Access authentication notice without crashing |
| Pipeline run fails on Run Now | Shows error toast and refreshes run history with error details |
| Zero runs recorded yet | Shows empty-state guidance with working Run Now / Dry Run controls |

## Acceptance criteria

- `/admin` renders pipeline health, dataset freshness, and run history using the repo's design tokens and shared components.
- Triggering Run Now, Dry Run, or Enable/Disable updates state and refreshes the dashboard.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
