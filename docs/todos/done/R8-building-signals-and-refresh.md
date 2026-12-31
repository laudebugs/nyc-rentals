# R8: Phase 2 — Ingest NYC Open Data building signals and scheduled listing refresh

| Field | Value |
|---|---|
| ID | `R8` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D9 |
| Depends on | R2, R7b |
| ADRs | None |
| Branch | `feat/r8-building-signals-and-refresh` |
| PR title | `feat(signals): add court cases, permits, evictions and listing refresh` |
| Size | M |
| PR | [laudebugs/nyc-rentals#37](https://github.com/laudebugs/nyc-rentals/pull/37) |

## Goal

Layer optional Phase 2 NYC Open Data building signals (HPD litigations, DOB permits, evictions) onto D1 buildings and add a GitHub Actions scheduled refresh to build multi-snapshot lease-cycle history.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D9 defines Phase 2 public NYC Open Data signals and CI-based scheduled refreshes (`deploy.mode: "ci-only"`).
- Research corpus `notes/phase1-coverage.md`: confirms PLUTO has no BIN column; BIN comes solely from HPD registrations.

## Scope

**In scope:**
- D1 migration `migrations/0005_building_signals.sql`: `building_signals_summary` per BBL (recent HPD litigations, trailing 12-month DOB A1/A2 alteration permits, trailing 24-month executed evictions, observed building turnover months, and `updated_at`).
- Ingestion script `scripts/ingest/ingest_signals.mjs` pulling public Socrata datasets (`59kj-x8nc`, `ipu4-2q9a`, `6z8x-wfk4`) aggregated by BBL (and by HPD BIN where present).
- Vendored episode-lifecycle module `scripts/ingest/lifecycle.mjs` (ported from the research corpus's `SCHEMA3` lifecycle rules) to advance snapshots and track `offMarketDate` + repeat episodes in D1.
- Scheduled GitHub Actions workflow `.github/workflows/refresh-data.yml` running periodic refreshes and remote D1 updates through CI only.
- Expose `signals` on `GET /api/buildings/:bbl` and extend the building record in `BuildingDrawer` with HPDOnline and DOB BIS links.

**Out of scope:**
- Unit-level lease-expiry promises (explicitly non-public per research), paid API feeds.

## Target files

| File | Change |
|---|---|
| `migrations/0005_building_signals.sql` | (new) building signals summary table |
| `scripts/ingest/ingest_signals.mjs` | (new) NYC Open Data BBL/HPD-BIN signal aggregator |
| `scripts/ingest/lifecycle.mjs` | (new) vendored listing episode-lifecycle tracker |
| `.github/workflows/refresh-data.yml` | (new) scheduled CI workflow for snapshots and remote D1 sync |
| `src/worker/api/building-detail.ts` | (edit) include `signals` in `/api/buildings/:bbl` |
| `src/web/components/BuildingDrawer.tsx` | (edit) display Building Record & Signals panel |
| `test/ingest/ingest_signals.test.mjs` | (new) aggregation and lifecycle unit tests |

## Steps

- [x] Add `migrations/0005_building_signals.sql`, `ingest_signals.mjs`, and `lifecycle.mjs` with fixture tests.
- [x] Join `building_signals_summary` into `GET /api/buildings/:bbl`.
- [x] Add the Building Record & Signals section to `BuildingDrawer` with source dates and HPDOnline/DOB deep links.
- [x] Add `.github/workflows/refresh-data.yml` and verify dry-run locally.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Building with zero litigations, permits, or evictions | Displays `0` with last-updated date, not missing or error |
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

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31. A building's details show its housing court cases, evictions and renovation permits. Listings that leave the market now close by themselves.

- **PR:** [laudebugs/nyc-rentals#37](https://github.com/laudebugs/nyc-rentals/pull/37) (`feat/r8-building-signals-and-refresh`)
- **Delivered:**
  - **Signals:** a daily job, `building-signals`, counts them for each building. `GET /api/buildings/:bbl` returns them with the day of the check. The building's record shows them, and a building with none shows `0`.
  - **Listings:** the HousingAnywhere job reads the whole site each day, where it read 100 homes before. A home that is missing closes on that day. One that returns starts a new episode, and `listing_episodes` keeps the old one.
- **Differs from the plan:**
  - **Where it runs:** in Cloudflare's daily cron, not in GitHub Actions, which this account cannot run. So there is no workflow file and no script in `scripts/ingest/`.
  - **Migration:** the number is `0010`, because `0005` to `0009` were taken. The table is `building_signals`.
  - **Permits:** they come from DOB NOW (`rbx6-tga4`) as well as the older system (`ipu4-2q9a`), which holds only about 5,000 alterations for 2026. New buildings and demolitions are left out by their job type (`w9ak-ipjd`).
  - **Turnover months:** not built. The listings go back only two days, so there is no turnover to measure yet.
- **Edge cases:** A building without a BIN is found by its BBL or its lot, so no signal is unavailable. A list that suddenly holds less than half stops the run, and the old counts stay.
- **Reviews:** Two fresh reviewers looked at behaviour with the spec, and at readability. The worst fault: a home could close while the site still offered it. All findings are fixed.
- **Verification:**
  - Both jobs ran on real data against a local database. They found signals for 27,843 of 172,630 buildings, and all 631 groups of homes.
  - The counts for 101 East 168 Street match the city's own lists.
  - The first strict reading of the listings site missed one of 769 homes, because homes with the same date change places between pages. With a fixed order, six readings out of six were complete.
  - `make check`, 384 unit tests and 51 browser tests pass.
- **Not covered:**
  - The city's list names no building for 1 in 10 evictions. The building's record says so.
  - Only HousingAnywhere is refreshed each day. Listings from the other sites still come from the first load.
  - Migration `0010` must run on the live database before the deploy, or the building page fails.
