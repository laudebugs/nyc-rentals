# R2: Build data ingestion pipeline and D1 schema for buildings, portfolios, and listings

| Field | Value |
|---|---|
| ID | `R2` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D2, D3, D5, D7 |
| Depends on | R1 |
| ADRs | [0003](../../decisions/0003-data-scope-and-privacy.md) |
| Branch | `feat/r2-building-and-listing-ingestion` |
| PR title | `feat(data): add d1 schema and modular ingestion pipeline for buildings and listings` |
| Size | M |
| PR | #7 |

## Goal

Design the D1 SQLite schema and build modular offline ingestion scripts that transform `~/git/research/nyc-rentals` plus PLUTO coordinates into indexed D1 tables for apartment buildings, portfolio tiers, business contacts, and listings.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D2 (172,630 apartment buildings with 3+ units, `COALESCE(billingBbl, bbl)` condo join, unmatched area listings), D3 (PLUTO lat/lon), D5 (owner and agent tiers), D7 (business contacts only, omit individual home addresses).

## Scope

**In scope:**
- D1 SQL migration (`migrations/0001_initial.sql`): `buildings` (with `lat_bucket`, `lon_bucket`, `num_floors`, `isCondo`, `bldgClass`, `rgbStabilized`), `entities` (normalized owners/agents, portfolio counts/tiers, `is_mortgage_servicer`, published business contacts), `building_entities`, `listings` (nullable `bbl` for unmatched area listings, `feesAsStated`, `applyUrl`, `listerRole`, `availableDate`, `moveOutDate`), and `data_sources`.
- Modular ingestion scripts under `scripts/ingest/`:
  - `pluto_geo.mjs`: loads `data/enrichment/pluto-geo.jsonl` (172,630 geocoded 3+ unit buildings with `latitude`, `longitude`, `numfloors`, `yearbuilt`, `bldgclass`) and merges with `building-universe.jsonl`.
  - `entities_portfolios.mjs`: computes normalized owner, head-officer, and managing-agent portfolio tiers; merges `data/managing-agents.jsonl` (5,949 entities: 1,173 reachable + 24 flagged `mortgage-default-servicing` entities) and matching property-manager entries from `data/platforms.jsonl`; omits individual owners' HPD home mailing addresses from D1 entirely.
  - `clean_listings.mjs`: joins `data/listings/current.jsonl` to buildings via `COALESCE(billingBbl, bbl)`, keeps `bbl: null` listings for the area feed, excludes London-HQ `uhomes` coordinates, normalizes `"now"`/`"asap"` dates, and aggregates observed building rent stats.
  - `load_d1_local.sh`: chunked `--local` Wrangler D1 loader for development (remote D1 loads run through CI only per `project-policy.json`).
- Add ADR (architecture decision record) `0003` in `docs/decisions/` documenting apartment-building scope and PII omission.
- Fixture-backed unit tests.

**Out of scope:**
- Transit layers and rent benchmarks (`R3`), API routes (`R5`), live HPD/DOB signals (`R8`).

## Target files

| File | Change |
|---|---|
| `migrations/0001_initial.sql` | (new) D1 schema and spatial/filter indexes |
| `scripts/ingest/pluto_geo.mjs` | (new) PLUTO coordinate join and 3+ unit filter |
| `scripts/ingest/entities_portfolios.mjs` | (new) portfolio tiering, business contact merge, and PII exclusion |
| `scripts/ingest/clean_listings.mjs` | (new) `billingBbl` join, listing cleaning, and observed rent aggregation |
| `scripts/ingest/sql-helpers.mjs` | (new) JSONL streaming, SQL escaping, and entity-name normalization |
| `scripts/ingest/build_seed.mjs` | (new) CLI orchestrator writing chunked SQL seed files |
| `scripts/ingest/load_d1_local.sh` | (new) local-only chunked Wrangler D1 loader |
| `test/ingest/ingest_buildings.test.mjs` | (new) unit tests on sample fixtures |
| `docs/decisions/0003-data-scope-and-privacy.md` | (new) ADR for D2 and D7 |

## Steps

- [x] Write `migrations/0001_initial.sql` with spatial bucket, borough, rent-stabilized, and tier indexes.
- [x] Implement `pluto_geo.mjs`, `entities_portfolios.mjs`, and `clean_listings.mjs` with clean module boundaries.
- [x] Implement `build_seed.mjs` and `load_d1_local.sh` (enforcing `--local` only) and record ADR `0003`.
- [x] Validate against local D1 and add fixture unit tests.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Condo listing with `billingBbl` differing from `bbl` | Joins building via `COALESCE(billingBbl, bbl)` (preserves all 180 condo listings) |
| Listing with `bbl: null` (e.g., `listings-project`) | Stored in `listings` with `bbl = NULL` for neighborhood feed, never dropped |
| Single-asset LLC with institutional managing agent | Raw owner tier `single-building`; agent tier `institutional` (both stored) |
| `uhomes` listing with `"2 Dyott St, London"` | Excluded from NYC map pins (`bbl = NULL`, `geo_valid = 0`) |
| `managing-agents.jsonl` entity with `entityClass = "mortgage-default-servicing"` | Stored with `is_mortgage_servicer = 1` so UI warns it is not a leasing office; a person's name is left out |
| Contact with no `sourceUrl`, or one taken from a forum post | Not stored |
| Contact taken from a directory instead of the firm's own site | Stored with its source, so the UI can label it |
| `managing-agents.jsonl` entity that is a person, including the many with no `entityClass` | No contact stored, even when it repeats a firm's phone |
| Individual owner HPD home address | Omitted from D1 completely |
| Unparsed `availableDate` (`"now"`, `"asap"`) | Normalized to snapshot date with `availableImmediate = 1` |

## Acceptance criteria

- Running the ETL on fixtures passes all unit tests with 0 individual-owner home addresses in D1.
- Local D1 loads cleanly and returns sub-50 ms bounding-box queries on indexed apartment buildings.

## Tests

- Unit tests covering `billingBbl` joins, portfolio tiering, mortgage-servicer flagging, PII omission, and listing date/geo cleaning (≥16 cases).

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/decisions/README.md`, `docs/agents/layout.md`.

## Risks and open questions

- Choosing how to assign neighborhoods: `pluto-geo.jsonl` `nta` is null on every row, so use the city's NTA boundaries with `latitude`/`longitude`, or `cd`/ZIP.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **Schema:** `migrations/0001_initial.sql` creates `buildings`, `entities`, `building_entities`, `listings`, and `data_sources` with spatial bucket, tier, stabilization, and date indexes.
- **Ingestion modules:** `scripts/ingest/{sql-helpers,pluto_geo,entities_portfolios,clean_listings,build_seed}.mjs` plus local-only `scripts/ingest/load_d1_local.sh` (passes `CI=true` for non-interactive local migration apply and refuses `--remote`).
- **Privacy & provenance rules:** Suppresses contacts for person-named entities (including missing `entityClass`) and drops contacts without a `sourceUrl` or from forums. Labels directory-sourced contacts (`contact_source_type = 'directory'`), flags `mortgage-default-servicing` entities without person names, and omits home mailing addresses for individual owners and person-named agents.
- **Verified:** `make check`, Vitest (25/25: 5 Worker + 20 ingestion tests), and live local D1 smoke load (500 real NYC buildings, 226 with direct contact; 1,521 listings, 45 London-HQ `uhomes` rows flagged `geo_valid = 0`).
