# R5: Build D1-backed Buildings, Listings, Transit, and Agent REST API

| Field | Value |
|---|---|
| ID | `R5` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D5, D6, D7, D11 |
| Depends on | R2b, R2c, R3 |
| ADRs | None |
| Branch | `feat/r5-buildings-and-transit-api` |
| PR title | `feat(api): add d1 endpoints for buildings, area listings, transit, and agent contacts` |
| Size | M |
| PR | — |

## Goal

Expose typed JSON API routes on the Cloudflare Worker for viewport building search, multi-filter queries, area-level unmatched listings, nearby transit lookup, and full building details with managing-agent contacts.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D2 (`billingBbl` join + unmatched area listings), D5 (owner/agent tiers), D6 (observed, ACS rent paid, and asking benchmarks), D7 (business contacts only and application context).

## Scope

**In scope:**
- `src/worker/api/search-buildings.ts` (`GET /api/buildings`): supports `bbox` (`west,south,east,north`), `zoom`, `borough`, `q`, `minRent`, `maxRent`, `beds`, `voucherSafmr`, `ownerTier`, `agentTier`, `directLeasing`, `affordableType` (`stabilized`, `mitchell-lama`, `housing-connect`, `nychdc`, `nycha`, `pact-rad`), `amiTier`, `elevator` (`yes`, `no`), `maxFloors`, `recentlySold`, `minUnits`, `maxUnits`, `hasListings`, `hasContact`, `moveInMonth` (`YYYY-MM`), `transitLine`, `transitMode`, `busClass`, `maxWalkMin`, `limit`, `offset`. Returns grid clusters at `zoom < 14` and individual building markers at `zoom >= 14`.
- `src/worker/api/building-detail.ts` (`GET /api/buildings/:bbl`): returns `bin`, `numFloors`, PLUTO/application profile (`isCondo`, `bldgClass`, `buildingCategory`, `rgbStabilized`), portfolio stats, `isMortgageServicer`, building record, business contacts, leasing portals, application policy, affordable pathways (with AMI/bedroom unit mix and NYCHA/PACT-RAD flags), amenities, and ACRIS/DPS freshness (`hpd_stale_flag`, `recently_sold_flag`, `dpsSubmetered`). Also joins listings (`COALESCE(billingBbl, bbl)`, with `listerRole`, `listerMatchesAgent`, `feesAsStated`, `applyUrl`), observed rents, ACS paid-vs-asking gap, ZIP SAFMR, and 16-year neighborhood rent history (`rentHistory`, `bestMoveMonth`).
- `src/worker/api/managers.ts` (`GET /api/managers`, `GET /api/managers/:slug`): returns direct-leasing management companies, their verified leasing contacts, application policies, and NYC building BBLs/coordinates for map highlighting.
- `src/worker/api/area-listings.ts` (`GET /api/listings/area`): returns unmatched (`bbl IS NULL`) listings and forward-dated move-outs filtered by borough, neighborhood, rent, beds, and `moveInMonth`.
- `src/worker/api/transit.ts` (`GET /api/transit`, `GET /api/meta`): returns transit stops/lines (with bus `service_class` and Citi Bike `capacity`), neighborhood/borough YoY rent trends, and dataset provenance from `data_sources`.
- `src/worker/api/affordable.ts` (`GET /api/affordable`): returns every affordable building (including those with no `bbl`), filtered by borough, `amiTier`, `extendedAffordability`, beds, age limit, and adapted homes.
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
| `src/worker/api/affordable.ts` | (new) affordable buildings, with or without a building match |
| `src/worker/api/transit.ts` | (new) transit stops and dataset provenance handlers |
| `src/shared/types.ts` | (new) shared request/response types |
| `test/worker/api-buildings.test.ts` | (new) API filter, clustering, and detail tests |

## Steps

- [ ] Define shared TypeScript types in `src/shared/types.ts`.
- [ ] Implement `search-buildings.ts` with validated query parsing, spatial bucket filtering, and low-zoom clustering.
- [ ] Implement `building-detail.ts`, `managers.ts`, and `area-listings.ts` covering `billingBbl` joins, `listerMatchesAgent`, leasing portals, and rent benchmarks.
- [ ] Implement `transit.ts` (including borough YoY trends in `/api/meta`) and add Vitest tests against seeded local D1 fixtures.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Invalid `bbox` or `minRent > maxRent` | `400 Bad Request` with structured error message |
| Unknown `bbl` on `/api/buildings/:bbl` or unknown `:slug` on `/api/managers/:slug` | `404 Not Found` |
| `zoom = 11` over Manhattan | Returns grid clusters rather than dumping 26k pins |
| Building with no listings | Returns `listings: []`, `observedRent: null`, and ACS + StreetEasy/HUD benchmarks with source labels |
| Affordable building with no `bbl` | Returned by `/api/affordable` with its address and `bbl: null` |
| Condo building queried by billing BBL | Returns all listings matched via `billingBbl` |

## Acceptance criteria

- All API routes validate inputs cleanly, use parameterized D1 queries, and pass Vitest integration tests.
- No individual-owner home addresses appear in any API response.

## Tests

- Vitest suite testing every filter combination (`directLeasing`, `affordableType`, `elevator`), low-zoom clustering, `billingBbl` detail joins, `/api/managers/:slug`, area listings, and 400/404 handling.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
