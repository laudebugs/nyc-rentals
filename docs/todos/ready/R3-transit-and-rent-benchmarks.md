# R3: Ingest NYC transit layers and neighborhood rent benchmarks

| Field | Value |
|---|---|
| ID | `R3` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D4 and D6 |
| Depends on | R2 |
| ADRs | None |
| Branch | `feat/r3-transit-and-rent-benchmarks` |
| PR title | `feat(data): ingest mta transit layers and public rent benchmarks` |
| Size | M |
| PR | — |

## Goal

Ingest NYC transit geometry (MTA subway lines, subway stations, and NYC Ferry terminals) for map overlays and proximity filtering, plus public rent benchmarks (StreetEasy aggregate market CSVs and HUD Fair Market Rents by ZIP) so every building shows transparent rent context even without an active listing.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D4 (transit layers in R2 + stations in D1) and D6 (two-tier observed vs. benchmark rents).

## Scope

**In scope:**
- D1 migration `migrations/0002_transit_and_benchmarks.sql`: `transit_stations`, `building_nearest_transit` (precomputed nearest stations + walking distance + served lines per BBL), and `rent_benchmarks` (by ZIP/neighborhood, bedroom count, source, and period).
- Scripts to download and build `transit/subway-lines.geojson`, `transit/subway-stations.geojson`, and `transit/ferry.geojson` for R2.
- Script to parse StreetEasy public aggregate median asking rent CSVs (by neighborhood/bedroom) and HUD Fair Market Rents (by ZIP/bedroom) into `rent_benchmarks` with source provenance in `data_sources`.
- Unit tests for nearest-station computation and CSV/FMR parsing.

**Out of scope:**
- Real-time GTFS train arrival feeds, paid RentCast AVM estimates, map rendering (`R4`, `R6`).

## Target files

| File | Change |
|---|---|
| `migrations/0002_transit_and_benchmarks.sql` | (new) transit and rent benchmark tables |
| `scripts/ingest/ingest_transit.mjs` | (new) MTA/Ferry GeoJSON builder + nearest-station indexer |
| `scripts/ingest/ingest_rent_benchmarks.mjs` | (new) StreetEasy CSV + HUD FMR parser |
| `test/ingest/transit_and_benchmarks.test.mjs` | (new) parser and proximity unit tests |

## Steps

- [ ] Add `migrations/0002_transit_and_benchmarks.sql`.
- [ ] Build `ingest_transit.mjs` to output R2-ready GeoJSON files and compute nearest subway/ferry stops per building BBL.
- [ ] Build `ingest_rent_benchmarks.mjs` to ingest StreetEasy neighborhood medians and HUD ZIP FMRs with source dates.
- [ ] Add fixture-based unit tests and verify against local D1.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Station serving multiple lines (`A/C/E`, `1/2/3`) | Lines stored normalized so filtering by any single line matches |
| Building with no active listings | Falls back to neighborhood/ZIP rent benchmark with explicit source label |
| Missing bedroom tier in benchmark CSV | Stored as `null` rather than interpolated |

## Acceptance criteria

- GeoJSON files validate as FeatureCollections with official MTA line color properties.
- Every geocoded building in D1 has nearest-station metadata (or explicit distance > 1.5 km flag) and a matching ZIP/neighborhood benchmark where published.

## Tests

- Unit tests for Haversine/walking-time station matching, multi-line normalization, and rent CSV parsing.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Risks and open questions

- Confirming current StreetEasy Data Dashboard public CSV URLs and licensing terms before bundling into the ingestion script.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
