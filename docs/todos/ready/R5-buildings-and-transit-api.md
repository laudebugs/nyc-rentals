# R5: Build D1-backed Buildings, Listings, Transit, and Agent REST API

| Field | Value |
|---|---|
| ID | `R5` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D5, D6, D7 |
| Depends on | R2, R3 |
| ADRs | None |
| Branch | `feat/r5-buildings-and-transit-api` |
| PR title | `feat(api): add d1 endpoints for buildings, filters, transit, and agent contacts` |
| Size | M |
| PR | — |

## Goal

Expose fast, typed JSON API routes on the Cloudflare Worker so the web app can query NYC buildings by map viewport, rent range, owner/agent scale, stabilization status, move-in date window, and nearby subway lines, and fetch full building details including managing-agent contacts.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D5 (owner and agent tiers), D6 (observed vs. benchmark rents), D7 (business contacts only and `listerRole`).

## Scope

**In scope:**
- `GET /api/buildings`: supports `bbox` (`west,south,east,north`), `zoom`, `borough`, `q` (address/agent search), `minRent`, `maxRent`, `beds`, `ownerTier`, `agentTier`, `minUnits`, `maxUnits`, `stabilized`, `hasListings`, `hasContact`, `moveInMonth` (`YYYY-MM`), `subwayLine`, `maxWalkMin`, `limit`, `offset`. Returns clustered/aggregated grid summaries at `zoom < 14` and individual building markers + summary cards at `zoom >= 14`.
- `GET /api/buildings/:bbl`: returns building profile, PLUTO attributes, owner & managing-agent portfolio stats, published business contacts (phone, email, website, apply URL, business mailing address), active & forward-dated listings with `listerRole`, observed rent stats, and ZIP/neighborhood rent benchmarks.
- `GET /api/transit`: returns station list and served lines for filter dropdowns and search autocomplete.
- `GET /api/meta`: returns dataset counts, snapshot dates, and benchmark provenance from `data_sources`.
- Parameterized SQL queries, strict query validation, and cache headers.

**Out of scope:**
- Frontend UI (`R6`, `R7`), live HPD/DOB signal endpoints (`R8`).

## Target files

| File | Change |
|---|---|
| `src/worker/api/buildings.ts` | (new) viewport search, clustering, and building detail handlers |
| `src/worker/api/transit.ts` | (new) transit stations and meta handlers |
| `src/shared/types.ts` | (new) shared request/response types |
| `test/worker/api-buildings.test.ts` | (new) API filter, clustering, and detail tests |

## Steps

- [ ] Define shared TypeScript types in `src/shared/types.ts`.
- [ ] Implement `/api/buildings` with validated query parsing, spatial bucket filtering, and low-zoom clustering.
- [ ] Implement `/api/buildings/:bbl` joining entities, resolved business contacts, active/forward-dated listings, nearest transit, and rent benchmarks.
- [ ] Implement `/api/transit` and `/api/meta`, plus comprehensive Vitest tests against seeded local D1 fixtures.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Invalid `bbox` or out-of-range `minRent > maxRent` | `400 Bad Request` with structured error message |
| Unknown `bbl` on `/api/buildings/:bbl` | `404 Not Found` |
| `zoom = 11` over Manhattan | Returns grid clusters rather than dumping 26k pins |
| Building with no listings | Returns `listings: []`, `observedRent: null`, and `benchmarkRent` with source label |

## Acceptance criteria

- All API routes validate inputs cleanly, use parameterized D1 queries, and pass Vitest integration tests.
- No private individual-owner home addresses appear in any API response.

## Tests

- Vitest suite testing every filter combination, low-zoom clustering, detail joins, and 400/404 handling.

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
