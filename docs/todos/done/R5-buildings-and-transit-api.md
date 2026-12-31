# R5: Build D1-backed Buildings, Listings, Transit, and Agent REST API

| Field | Value |
|---|---|
| ID | `R5` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D5, D6, D7, D11 |
| Depends on | R2b, R2c, R3 |
| ADRs | None |
| Branch | `feat/r5-buildings-and-transit-api` |
| PR title | `feat(api): add d1 endpoints for buildings, area listings, transit, and agent contacts` |
| Size | M |
| PR | #14 |

## Goal

Expose typed JSON API routes on the Cloudflare Worker for viewport building search, multi-filter queries, area-level unmatched listings, nearby transit lookup, and full building details with managing-agent contacts.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D2 (`billingBbl` join + unmatched area listings), D5 (owner/agent tiers), D6 (observed, ACS rent paid, and asking benchmarks), D7 (business contacts only and application context).

## Scope

**In scope:**
- `src/worker/api/search-buildings.ts` (`GET /api/buildings`): filters by `bbox`, `zoom`, `borough`, `q`, `minRent`, `maxRent`, `beds`, `underVoucherLimit`, `ownerTier`, `agentTier`, `directLeasing`, `affordableType` (`stabilized`, `mitchell-lama`, `housing-connect`, `nychdc`, `nycha`, `nycha-private`), and `amiTier`. Also supports `elevator`, `minFloors`, `maxFloors`, `newDeed`, `minUnits`, `maxUnits`, `hasListings`, `hasContact`, `moveInMonth`, `transitLine`, `transitMode`, `busClass`, `maxWalkMin`, `limit`, and `offset` (grid clusters at `zoom < 14`).
- `src/worker/api/building-detail.ts` (`GET /api/buildings/:bbl`): returns `bin`, `numFloors`, PLUTO/application profile (`isCondo`, `bldgClass`, `buildingCategory`, `rgbStabilized`), portfolio stats, `isMortgageServicer`, building record, contacts, leasing portals, application policy, affordable/NYCHA pathways, amenities, and ACRIS/DPS freshness (`hpd_stale_flag`, `new_deed_flag`, `dpsSubmetered`). Also joins listings (`COALESCE(billingBbl, bbl)`, with `listerRole`, `listerMatchesAgent`, `feesAsStated`, `applyUrl`), observed rents, ACS rent paid (never subtracted from an asking rent), ZIP SAFMR with its fiscal year, `rentHistory`, and the borough's `lowSeason`.
- `src/worker/api/managers.ts` (`GET /api/managers`, `GET /api/managers/:slug`): returns direct-leasing management companies, their verified leasing contacts, application policies, and NYC building BBLs/coordinates for map highlighting.
- `src/worker/api/area-listings.ts` (`GET /api/listings/area`): returns unmatched (`bbl IS NULL`) listings and forward-dated move-outs filtered by borough, neighborhood, rent, beds, and `moveInMonth`.
- `src/worker/api/transit.ts` (`GET /api/transit`, `GET /api/meta`): returns transit stops/lines (with bus `service_class` and Citi Bike `capacity`), neighborhood/borough YoY rent trends, and dataset provenance from `data_sources`.
- `src/worker/api/affordable.ts` (`GET /api/affordable`): returns every open lottery and re-rental (including those with no `bbl`), filtered by borough, `amiTier`, beds, age limit, and adapted homes.
- Parameterized SQL queries, strict query validation, and cache headers.

**Out of scope:**
- Frontend UI (`R6`, `R7a`, `R7b`), Phase 2 HPD/DOB signals (`R8`).

## Target files

| File | Change |
|---|---|
| `src/worker/api/search-buildings.ts` | (new) viewport search, filters, and low-zoom clustering |
| `src/worker/api/building-detail.ts` | (new) single-BBL detail, contact, listing, and benchmark joins |
| `src/worker/api/managers.ts` | (new) management company directory and portfolio map endpoint |
| `src/worker/api/area-listings.ts` | (new) unmatched area-level listings and move-out dates endpoint |
| `src/worker/api/affordable.ts` | (new) open lotteries and re-rentals, with or without a building match |
| `src/worker/api/transit.ts` | (new) transit stops and dataset provenance handlers |
| `src/shared/types.ts` | (new) shared request/response types |
| `test/worker/api-buildings.test.ts` | (new) API filter, clustering, and detail tests |

## Steps

- [x] Define shared TypeScript types in `src/shared/types.ts`.
- [x] Implement `search-buildings.ts` with validated query parsing, spatial bucket filtering, and low-zoom clustering.
- [x] Implement `building-detail.ts`, `managers.ts`, and `area-listings.ts` covering `billingBbl` joins, `listerMatchesAgent`, leasing portals, and rent benchmarks.
- [x] Implement `transit.ts` (including neighborhood/borough YoY trends in `/api/meta`) and add Vitest tests against seeded local D1 fixtures.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Invalid `bbox` or `minRent > maxRent` | `400 Bad Request` with structured error message |
| Unknown `bbl` on `/api/buildings/:bbl` or unknown `:slug` on `/api/managers/:slug` | `404 Not Found` |
| `zoom = 11` over Manhattan | Returns grid clusters rather than dumping 26k pins |
| Building with no listings | Returns `listings: []`, `observedRent: null`, and ACS + StreetEasy/HUD benchmarks with source labels |
| HPD production building with no open lottery or re-rental | Not returned by `/api/affordable`; `amiTier` on `/api/buildings` finds it |
| Open lottery or re-rental with no `bbl` | Returned by `/api/affordable` with its address and `bbl: null` |
| Condo building queried by billing BBL | Returns all listings matched via `billingBbl` |

## Acceptance criteria

- All API routes validate inputs cleanly, use parameterized D1 queries, and pass Vitest integration tests.
- No individual-owner home addresses appear in any API response.

## Tests

- Vitest suite testing every filter combination (`directLeasing`, `affordableType`, `amiTier`, `underVoucherLimit`, `minFloors`/`maxFloors`, `newDeed`, `busClass`, `elevator`), low-zoom clustering, `billingBbl` + `rentHistory` detail joins, `/api/managers/:slug`, `/api/affordable`, area listings, and 400/404 handling.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Risks and open questions

- Tuning `zoom` threshold (13 vs 14) and max markers per viewport response once tested on dense Manhattan blocks.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **PR:** #14 (`feat/r5-buildings-and-transit-api`)
- **Delivered:** `src/shared/types.ts`, `src/worker/api/{http,query-helpers,search-buildings,building-detail,managers,area-listings,affordable,transit}.ts`, wired in `src/worker/api-router.ts` (with `GET`/`HEAD` support, `405` + `Allow`, malformed-URI `400`, parameterized D1 queries, low-zoom clustering, `billingBbl` joins, non-person-only contact redaction, 16-year `rentHistory`, `hpdBuildingId`, and borough + neighborhood YoY trends in `/api/meta`), `docs/agents/layout.md`, and 11 SQLite-backed end-to-end API tests in `test/worker/api-buildings.test.ts`.
- **Verification:** `make check` and 157/157 Vitest tests passing.
