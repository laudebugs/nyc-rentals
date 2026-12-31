# R3: Ingest NYC transit layers and rent payment benchmarks

| Field | Value |
|---|---|
| ID | `R3` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D4, D6, and D11 |
| Depends on | R2b |
| ADRs | None |
| Branch | `feat/r3-transit-and-rent-benchmarks` |
| PR title | `feat(data): ingest full nyc transit layers and rent benchmarks` |
| Size | M |
| PR | — |

## Goal

Ingest NYC transit geometry (Subway, Bus, commuter rail, Ferry, Citi Bike) for map overlays and proximity filters, plus public rent benchmarks (ACS rent paid, StreetEasy medians, HUD FMR) for off-market buildings.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D4 (full transit layers in R2 + station/stop index in D1) and D6 (distinguishing ACS rent paid from asking-rent benchmarks).

## Scope

**In scope:**
- D1 migration `migrations/0003_transit_and_benchmarks.sql`: adds `transit_stops` (modes `subway`/`bus`/`rail`/`ferry`/`citibike`, bus `service_class`, Citi Bike `capacity`) and `building_nearest_transit`. Also adds `rent_benchmarks` (2024 ACS tract rent paid, latest StreetEasy neighborhood rent, 410 ZIP SAFMRs with their fiscal year) and `neighborhood_rent_trends` (2010–2026 monthly series, `yoyChangePct`) and a borough-level `low_season` (first and last month usually under the yearly average).
- Script `scripts/ingest/ingest_transit.mjs` packages the six verified `data/enrichment/transit/*.geojson` layers for R2 (preserving bus `service_class` and Citi Bike `capacity`) and computes nearest-stop D1 rows.
- Script `scripts/ingest/ingest_rent_benchmarks.mjs` loads `data/enrichment/rent-acs-paid.jsonl`, `data/enrichment/rent-streeteasy.jsonl` (142,968 monthly rows across 176 neighborhoods + boroughs), and `data/enrichment/rent-hud-fmr.jsonl` (410 ZIP SAFMRs; HUD's FY2026 ended 2026-09-30, so use the FY2027 file if it is out) with provenance in `data_sources`.
- Unit tests for nearest-stop computation and benchmark parsers.

**Out of scope:**
- Real-time GTFS train/bus arrival feeds, paid RentCast AVM estimates, map rendering (`R4`, `R6`).

## Target files

| File | Change |
|---|---|
| `migrations/0003_transit_and_benchmarks.sql` | (new) transit stops, rent benchmarks, and neighborhood rent-trend tables |
| `scripts/ingest/ingest_transit.mjs` | (new) multi-mode NYC transit GeoJSON packager + nearest-stop indexer |
| `scripts/ingest/ingest_rent_benchmarks.mjs` | (new) ACS rent-paid, StreetEasy JSONL + seasonality, and HUD SAFMR loader |
| `test/ingest/transit_and_benchmarks.test.mjs` | (new) parser and proximity unit tests |

## Steps

- [ ] Add `migrations/0003_transit_and_benchmarks.sql`.
- [ ] Build `ingest_transit.mjs` to output R2-ready GeoJSON files for subway, bus, commuter rail, ferry, and Citi Bike, and compute nearest stops per BBL.
- [ ] Build `ingest_rent_benchmarks.mjs` to ingest ACS median gross rent paid, StreetEasy medians, and HUD ZIP FMRs with source dates.
- [ ] Add fixture-based unit tests and verify against local D1.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Station serving multiple lines (`A/C/E`, `1/2/3`) | Lines stored normalized so filtering by any single line matches |
| Building with no active listings | Returns ACS rent paid + StreetEasy/HUD benchmarks with explicit metric and source labels |
| Missing bedroom tier in benchmark CSV | Stored as `null` rather than interpolated |

## Acceptance criteria

- All transit GeoJSON files validate as FeatureCollections with mode and line color properties.
- Every geocoded building in D1 has nearest-transit metadata and matching rent benchmarks where published.

## Tests

- Unit tests for Haversine/walking-time matching, multi-line normalization, bus `service_class` and Citi Bike `capacity`, borough `low_season`, and ACS/StreetEasy/SAFMR loading.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Risks and open questions

- Confirming neighborhood name mapping between `rent-streeteasy.jsonl` (176 neighborhoods) and building ZIP codes, since PLUTO `nta` is empty. Where a ZIP spans several neighborhoods, use the borough and say so on screen.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
