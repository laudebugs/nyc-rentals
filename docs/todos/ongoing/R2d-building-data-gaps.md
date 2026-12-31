# R2d: Fill three gaps in the building data

| Field | Value |
|---|---|
| ID | `R2d` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D6, D9 |
| Depends on | R2c, R3, R7a |
| ADRs | None |
| Branch | `fix/r2d-building-data-gaps` |
| PR title | `fix(data): fill the owner, census tract and building record gaps` |
| Size | M |
| PR | — |

## Goal

Make three facts right for every building: whether its owner is known, what people around it pay in rent, and what its city record holds.

## Context

- `R7a` worked around the first two gaps in the API and left the third open.
- City records write `UNAVAILABLE OWNER` (5,259 buildings) and `NAME NOT ON FILE` (507) when no owner is known. The import counted each as one large landlord.
- The census survey (ACS) gives rent paid per census tract only, and no building held its tract.
- `building_record` is empty, locally and live.

## Scope

**In scope:**
- Treat both names as placeholders in the import, and clean the rows already loaded.
- Store each building's 2020 census tract, and use it for rent paid.
- Find out why `building_record` was never filled, fix that, and fill it locally.

**Out of scope:**
- Any change to the live database. The owner runs it by hand.
- Litigations, permits and evictions (`R8`).

## Target files

| File | Change |
|---|---|
| `scripts/ingest/entities_portfolios.mjs` | two more placeholder names |
| `scripts/ingest/socrata.mjs` | (new) paged download, moved out of the building-record importer |
| `scripts/ingest/ingest_census_tracts.mjs` | (new) tract of each building, from PLUTO |
| `scripts/ingest/ingest_building_record.mjs` | ask for columns that exist |
| `migrations/0006_building_census_tract.sql` | (new) `buildings.census_tract` |
| `migrations/0007_placeholder_owners.sql` | (new) clean the rows already loaded |
| `src/worker/api/building-detail.ts` | rent paid from the building's own tract |
| `src/web/building/rents.ts` | name the tract, not the borough |

## Steps

- [ ] Add the placeholders and the clean-up migration.
- [ ] Add the tract column, its importer, and the API query.
- [ ] Fix the building-record download, run it, and load the result locally.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Building whose tract has no published rent | No rent paid, never another tract's |
| Building without a tract in PLUTO | `census_tract` stays null, and no rent paid shows |
| Tract at the survey's top value (3,501) | Reads "more than $3,500" |
| The city renames a column | The download fails loudly and names it |

## Acceptance criteria

- No building with a placeholder owner matches "Large portfolios".
- A building's rent paid is the figure of its own tract, and says so.
- `building_record` holds a row for each building in the local database.

## Tests

- Unit tests in `test/ingest/`, `test/worker/` and `test/web/` for each edge case.

## Live reads

NYC Open Data (Socrata), without a key: about 100 requests of up to 50,000 rows for a full run, at most three at a time.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/commands.md`, `docs/plans/nyc-rentals-app.md`.

## Risks and open questions

- The live load writes many rows. The owner checks the D1 plan's write limit first.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
