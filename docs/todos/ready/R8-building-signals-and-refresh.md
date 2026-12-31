# R8: Phase 2 — Ingest NYC Open Data building signals and scheduled listing refresh

| Field | Value |
|---|---|
| ID | `R8` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D9 |
| Depends on | R2, R7b |
| ADRs | None |
| Branch | `feat/r8-building-signals-and-refresh` |
| PR title | `feat(signals): add phase 2 hpd/dob/eviction signals and ci listing refresh` |
| Size | M |
| PR | — |

## Goal

Layer optional Phase 2 NYC Open Data building signals (HPD violations, litigations, DOB permits, evictions) onto D1 buildings and add a GitHub Actions scheduled refresh to build multi-snapshot lease-cycle history.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D9 defines Phase 2 public NYC Open Data signals and CI-based scheduled refreshes (`deploy.mode: "ci-only"`).
- Research corpus `notes/phase1-coverage.md`: confirms PLUTO has no BIN column; BIN comes solely from HPD registrations.

## Scope

**In scope:**
- D1 migration `migrations/0003_building_signals.sql`: `building_signals_summary` per BBL (open HPD Class B/C violations, recent HPD litigations, trailing 12-month DOB A1/A2 alteration permits, trailing 24-month executed evictions, observed building turnover months, and `updated_at`).
- Ingestion script `scripts/ingest/ingest_signals.mjs` pulling public Socrata datasets (`wvxf-dwi5`, `59kj-x8nc`, `ipu4-2q9a`, `6z8x-wfk4`) aggregated by BBL (and by HPD BIN where present).
- Vendored episode-lifecycle module `scripts/ingest/lifecycle.mjs` (ported from the research corpus's `SCHEMA3` lifecycle rules) to advance snapshots and track `offMarketDate` + repeat episodes in D1.
- Scheduled GitHub Actions workflow `.github/workflows/refresh-data.yml` running periodic refreshes and remote D1 updates through CI only.
- Expose `signals` on `GET /api/buildings/:bbl` and render a compact "Building Record & Signals" section in `BuildingDrawer` with HPDOnline and DOB BIS links.

**Out of scope:**
- Unit-level lease-expiry promises (explicitly non-public per research), paid API feeds.

## Target files

| File | Change |
|---|---|
| `migrations/0003_building_signals.sql` | (new) building signals summary table |
| `scripts/ingest/ingest_signals.mjs` | (new) NYC Open Data BBL/HPD-BIN signal aggregator |
| `scripts/ingest/lifecycle.mjs` | (new) vendored listing episode-lifecycle tracker |
| `.github/workflows/refresh-data.yml` | (new) scheduled CI workflow for snapshots and remote D1 sync |
| `src/worker/api/building-detail.ts` | (edit) include `signals` in `/api/buildings/:bbl` |
| `src/web/components/BuildingDrawer.tsx` | (edit) display Building Record & Signals panel |
| `test/ingest/ingest_signals.test.mjs` | (new) aggregation and lifecycle unit tests |

## Steps

- [ ] Add `migrations/0003_building_signals.sql`, `ingest_signals.mjs`, and `lifecycle.mjs` with fixture tests.
- [ ] Join `building_signals_summary` into `GET /api/buildings/:bbl`.
- [ ] Add the Building Record & Signals section to `BuildingDrawer` with source dates and HPDOnline/DOB deep links.
- [ ] Add `.github/workflows/refresh-data.yml` and verify dry-run locally.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Building with zero violations/permits/evictions | Displays `0` with last-updated date, not missing or error |
| Building with no HPD-sourced BIN | Joins by BBL where available and marks BIN-only DOB signals as unavailable |

## Acceptance criteria

- `GET /api/buildings/:bbl` returns signal counts and provenance dates; `BuildingDrawer` renders them cleanly.
- `make check` and `make test` pass.

## Tests

- Unit tests for Socrata signal aggregation by BBL/HPD-BIN, episode-lifecycle transitions, and drawer rendering.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (mark plan `Done` once all todos and live checks complete).

## Risks and open questions

- NYC Open Data Socrata rate limits without an app token; script supports optional `NYC_OPEN_DATA_APP_TOKEN` env var without requiring it.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
