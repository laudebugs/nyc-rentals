# R2: Build data ingestion pipeline and D1 schema for buildings, owners, agents, and listings

| Field | Value |
|---|---|
| ID | `R2` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D2, D3, D5, D7 |
| Depends on | R1 |
| ADRs | None |
| Branch | `feat/r2-building-and-listing-ingestion` |
| PR title | `feat(data): add d1 schema and ingestion pipeline for buildings, portfolios, and listings` |
| Size | M |
| PR | — |

## Goal

Design the D1 SQLite schema and build repeatable offline ingestion scripts that transform `~/git/research/nyc-rentals` plus PLUTO coordinates into clean, indexed D1 tables for buildings, owner/agent portfolio tiers, resolved business contacts, and active or forward-dated listings.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D2 (multi-family + HPD-registered scope), D3 (PLUTO lat/lon join), D5 (owner and managing-agent portfolio tiers), D7 (published business contacts only, strict `listerRole` attribution).

## Scope

**In scope:**
- D1 SQL migrations (`migrations/0001_initial.sql`): `buildings`, `entities` (owners/agents with portfolio counts & tiers + published business contacts), `building_entities`, `listings`, and `data_sources`.
- Spatial grid index columns (`lat_bucket`, `lon_bucket`) on `buildings` for fast viewport queries.
- Ingestion script (`scripts/ingest/build_seed.py` or `.mjs`) that:
  - Filters `building-universe.jsonl` to `unitsRes >= 3` plus HPD-registered 1–2 family rentals (~207k buildings).
  - Joins `latitude`, `longitude`, and `nta` from NYC Open Data PLUTO (`64uk-42ks`).
  - Normalizes owner/head-officer/managing-agent names to compute portfolio building & unit counts and tiers.
  - Merges published business contacts from `shards/c2b-pilot50.jsonl` and `data/platforms.jsonl` (excluding individual home addresses from public fields).
  - Cleans `data/listings/current.jsonl` (excludes London-HQ `uhomes` geo errors, normalizes `"now"`/`"asap"` dates, preserves `listerRole`, `availableDate`, `moveOutDate`, `availabilityTier`).
- Fixture-backed unit tests for normalization, tiering, and privacy filtering.

**Out of scope:**
- Transit layers and neighborhood rent benchmarks (`R3`), API routes (`R5`), live HPD/DOB signals (`R8`).

## Target files

| File | Change |
|---|---|
| `migrations/0001_initial.sql` | (new) D1 schema and indexes |
| `scripts/ingest/ingest_buildings.mjs` | (new) building, portfolio, contact, and listing ETL |
| `scripts/ingest/load_d1.sh` | (new) chunked local/remote Wrangler D1 loader |
| `test/ingest/ingest_buildings.test.mjs` | (new) unit tests on sample fixtures |

## Steps

- [ ] Write `migrations/0001_initial.sql` with spatial bucket, borough, rent-stabilized, and tier indexes.
- [ ] Implement PLUTO coordinate fetch/cache (`bbl -> lat, lon, nta`) and merge with `building-universe.jsonl`.
- [ ] Implement entity normalization, portfolio tier classification, and `c2b-pilot50` + `platforms` contact merge.
- [ ] Implement `current.jsonl` cleaner and per-building observed rent aggregation.
- [ ] Validate against local D1 (`wrangler d1 execute --local`) and write unit tests.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Single-asset LLC with institutional managing agent | Raw owner tier `single-building`; agent tier `institutional` (both stored) |
| `uhomes` listing with `"2 Dyott St, London"` | Flagged/excluded from NYC map coordinates (`bbl = null`) |
| Individual owner HPD home address | Stored in private/unexported layer or omitted from public API columns |
| Unparsed `availableDate` (`"now"`, `"asap"`) | Normalized to snapshot date with `availableImmediate = 1` |

## Acceptance criteria

- Running the ETL on the fixture set passes all unit tests with 0 privacy leaks.
- Local D1 loads cleanly and returns sub-50 ms bounding-box queries on indexed buildings.

## Tests

- Unit tests covering normalization, portfolio tiering, contact attribution, and listing date/geo cleaning (≥10 cases).

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`, `docs/plans/nyc-rentals-app.md` (status if needed).

## Risks and open questions

- Confirming exact PLUTO Socrata column names for NTA (`nta2020` / `cd` / `latitude` / `longitude`) during implementation.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
