# R2c: Ingest violations, heat complaints and bedbug reports for the building record

| Field | Value |
|---|---|
| ID | `R2c` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D9 |
| Depends on | R3 |
| ADRs | None |
| Branch | `feat/r2c-building-record` |
| PR title | `feat(data): ingest open violations, heat complaints and bedbug reports per building` |
| Size | M |
| PR | #12 |

## Goal

Load each building's open housing violations, heat and hot water complaints, and bedbug reports into D1, so the first release can show a building's record beside its rent and contacts.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D9 puts these three signals in v1 because the building, rental, compare and manager screens all show them.
- The three sources are public NYC Open Data sets that need no key.

## Scope

**In scope:**
- D1 migration `migrations/0004_building_record.sql`: `building_record` per BBL (open violations in total and by class A, B and C, heat and hot water complaints in the last 12 months, bedbug units and filing year, `hpd_registered`, and `checked_at` per source).
- Script `scripts/ingest/ingest_building_record.mjs` reading HPD violations (`wvxf-dwi5`), HPD complaints (`ygpa-z7cr`) and bedbug reports (`wz6d-d3jb`).
- Open violations per 100 homes for each managing agent, counting registered buildings only.

**Out of scope:**
- Litigations, permits, evictions and the scheduled refresh (`R8`), API routes (`R5`), screens (`R6`, `R7a`, `R7b`).

## Target files

| File | Change |
|---|---|
| `migrations/0004_building_record.sql` | (new) building record table |
| `scripts/ingest/ingest_building_record.mjs` | (new) loader for the three sources |
| `test/ingest/ingest_building_record.test.mjs` | (new) aggregation tests on fixtures |

## Steps

- [x] Add the migration.
- [x] Load the three sources in batches, joining violations by HPD building ID first and by borough, block and lot where the ID finds nothing.
- [x] Add fixture tests and check totals against local D1.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Registered building with no violations | Stores `0` with the date checked |
| Building outside the HPD register | Stores `null`, so the screen says "no record" and never "none" |
| Violations found by building ID and by lot | Counted once |
| Bedbug report from an earlier year | Keeps the filing year, so the screen can name it |

## Acceptance criteria

- Every registered building has a count and a date for each source.
- A manager's rate leaves out buildings that are not on the register.

## Tests

- Unit tests for each edge case above.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Risks and open questions

- Older buildings tend to have more violations, so the screens state a building's age beside its count.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **PR:** #12 (`feat/r2c-building-record`)
- **Delivered:** `migrations/0004_building_record.sql` (`building_record`, `entity_violation_rates`), `scripts/ingest/ingest_building_record.mjs` (batch Socrata loader with `$order=:id` and truncation guard, HPD-building-ID-first + borough/block/lot fallback join with deduplication, registered `0` vs. unregistered `NULL` semantics, bedbug `filing_year` preservation, and registered-only managing-agent violation rates per 100 units), shared `parseIsoDate`/`subtractMonthsIso` in `scripts/ingest/sql-helpers.mjs`, and 10 unit tests in `test/ingest/ingest_building_record.test.mjs`. No top-level path changed in `docs/agents/layout.md`.
- **Verification:** Local D1 migrations `0001`–`0004` applied cleanly; `make check` and 126/126 Vitest tests passing.
