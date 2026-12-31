# R8: Ingest NYC Open Data building signals and wire scheduled listing refreshes

| Field | Value |
|---|---|
| ID | `R8` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D9 |
| Depends on | R2, R7 |
| ADRs | None |
| Branch | `feat/r8-building-signals-and-refresh` |
| PR title | `feat(signals): add hpd/dob/eviction building signals and scheduled listing refresh` |
| Size | M |
| PR | — |

## Goal

Layer public NYC Open Data building health and turnover signals (HPD violations, HPD litigations, DOB alteration permits, and marshal evictions) onto every building in D1 and add a scheduled snapshot refresh job so renters planning months ahead see building condition and emerging turnover history.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D9 defines the public NYC Open Data signals and multi-snapshot lifecycle refresh.
- Research corpus `notes/predictive-availability.md`: outlines how alteration permits, evictions, and repeat listing episodes inform building-level availability watchlists.

## Scope

**In scope:**
- D1 migration `migrations/0003_building_signals.sql`: `building_signals_summary` per BBL (open HPD Class B/C violation counts, recent HPD litigation count, trailing 12-month DOB A1/A2 alteration permit count, trailing 24-month executed eviction count, and `updated_at`).
- Ingestion script `scripts/ingest/ingest_signals.mjs` pulling public Socrata datasets (`wvxf-dwi5`, `59kj-x8nc`, `ipu4-2q9a`, `6z8x-wfk4`) aggregated by BBL/BIN.
- Expose signal summary on `GET /api/buildings/:bbl` and render a compact "Building Record & Signals" section in `BuildingDrawer` (with links to HPDOnline and DOB BIS).
- Documented GitHub Actions / Cloudflare Cron schedule to run periodic listing snapshot updates and advance `lifecycle.py` into D1.

**Out of scope:**
- Unit-level lease-expiry promises (explicitly non-public per research), paid API feeds.

## Target files

| File | Change |
|---|---|
| `migrations/0003_building_signals.sql` | (new) building signals summary table |
| `scripts/ingest/ingest_signals.mjs` | (new) NYC Open Data BBL/BIN signal aggregator |
| `src/worker/api/buildings.ts` | (edit) include `signals` in `/api/buildings/:bbl` |
| `src/web/components/BuildingDrawer.tsx` | (edit) display Building Record & Signals panel |
| `test/ingest/ingest_signals.test.mjs` | (new) aggregation unit tests |

## Steps

- [ ] Add `migrations/0003_building_signals.sql` and build `ingest_signals.mjs` with fixture tests.
- [ ] Join `building_signals_summary` into `GET /api/buildings/:bbl`.
- [ ] Add the Building Record & Signals section to `BuildingDrawer` with source dates and HPDOnline/DOB deep links.
- [ ] Add scheduled refresh workflow documentation and dry-run verification.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Building with zero violations/permits/evictions | Displays `0` with last-updated date, not missing/error |
| Missing BIN on a PLUTO lot | Joins by BBL where available and marks DOB BIN signals as unavailable |

## Acceptance criteria

- `GET /api/buildings/:bbl` returns signal counts and provenance dates; `BuildingDrawer` renders them cleanly.
- `make check` and `make test` pass.

## Tests

- Unit tests for Socrata signal aggregation by BBL/BIN and drawer rendering of zero vs. elevated signal counts.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (mark plan `Done` once all todos and live checks complete).

## Risks and open questions

- NYC Open Data Socrata rate limits without an app token; script should support optional `NYC_OPEN_DATA_APP_TOKEN` env var without requiring it.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
