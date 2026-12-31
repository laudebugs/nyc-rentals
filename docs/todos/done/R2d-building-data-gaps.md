# R2d: Fill three gaps in the building data

| Field | Value |
|---|---|
| ID | `R2d` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D6, D9 |
| Depends on | R2c, R3, R7a |
| ADRs | None |
| Branch | `fix/r2d-building-data-gaps` |
| PR title | `fix(data): fill the owner, census tract and building record gaps` |
| Size | M |
| PR | #20 |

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

- [x] Add the placeholders and the clean-up migration.
- [x] Add the tract column, its importer, and the API query.
- [x] Fix the building-record download, run it, and load the result locally.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Building whose tract has no published rent | No rent paid, never another tract's |
| Building without a tract in PLUTO | `census_tract` stays null, and no rent paid shows |
| Seed folder left from a longer, earlier import | Its extra files are removed, so no old rows load |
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

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31.

- **PR:** #20 (`fix/r2d-building-data-gaps`)
- **Owners:** 5,766 buildings moved from tier `large` to `unknown`, which leaves 2,053 large ones. The API no longer needs its own list of placeholder names, so it is gone.
- **Census tract:** 172,543 of 172,630 buildings have one, from the `bct2020` column of PLUTO. 172,289 of them have a rent figure.
- **Why `building_record` was empty:** the importer asked the bedbug dataset for `filing_period_end_date`. The city spells it `filling_period_end_date`, so the download failed with HTTP 400 before any file was written. The research folder never held the three files that a run without `--fetch` needs.
- **Building record, locally:** 172,630 rows. 139,434 buildings are on the HPD register, 98,324 have open violations, 30,115 have heat complaints, and 115,981 have a bedbug report.
- **Paging:** the download now starts each page after the last row ID. Page offsets took over 50 seconds past two million rows. A full run takes about three minutes.
- **Reviews:** two fresh reviewers looked at correctness and readability. Their eight findings are fixed, and so is the one that a second, lighter review found.
- **Verification:** `make check`, 244 unit tests and 43 browser tests pass. A fresh import gives the same owner tiers as the migrated database. Three buildings match the city's own counts of violations and complaints, and its tracts. One was viewed in the browser.
- **Not covered:**
  - The live database is unchanged. The owner runs the commands in the pull request.
  - Where a lot holds several buildings, the bedbug figure comes from the latest report only.
  - The violations total includes class I orders, so it can be more than A, B and C together.
