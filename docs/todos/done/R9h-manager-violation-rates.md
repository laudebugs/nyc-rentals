# R9h: Refresh managers' violation rates in each daily run

| Field | Value |
|---|---|
| ID | `R9h` |
| Status | `done` |
| Plan | [hpd-full-refresh](../../plans/hpd-full-refresh.md), D4 |
| Depends on | R9f |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9h-manager-violation-rates` |
| PR title | `feat(ingest): refresh managers' violation rates each day` |
| Size | S |
| PR | #34 |

## Goal

The violation rate of each manager (a managing agent, role `agent` in the database) is as fresh as the building records it comes from, and equals what `scripts/ingest/ingest_building_record.mjs` gives.

## Context

- `R9f` refreshes all buildings each day. Only the importer filled `entity_violation_rates`, so the rates fell behind.
- `/admin` still describes the pipeline as a "resumable batch sync". That text is in the database.

## Scope

**In scope:**
- Compute the rates in D1 after the building records are written.
- A migration that corrects the description of the pipeline.

**Out of scope:**
- Applying the migration to the live database. That needs the owner's yes.
- Refreshing the links between managers and buildings.

## Target files

| File | Change |
|---|---|
| `src/worker/ingest/manager-violation-rates.ts` | (new) the two queries |
| `src/worker/ingest/hpd-building-record.ts` | (edit) call them |
| `migrations/0009_hpd_pipeline_description.sql` | (new) the description |
| `test/worker/hpd-building-record.test.ts` | (edit) compare the rates with the importer's |

## Steps

- [x] Measure the queries on a copy of the full data.
- [x] Build the step and its tests.
- [x] Compare every rate with the importer's.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A manager whose buildings have no known homes | A row without a rate |
| A manager with registered and unregistered buildings | Only the registered ones count |
| A manager who no longer has a registered building | The row is deleted |
| An owner of a building | No row |
| A dry run | The rates do not change |

## Acceptance criteria

- The pipeline and the importer give equal rates for the same links, buildings and records.
- Each query stays well within D1's limit of 30 seconds.

## Tests

- Vitest in `test/worker/`, with rows held in SQLite.

## Verification

```sh
make check
make test
```

## Docs to update

- The plan.

## Risks and open questions

- See the plan, section 6.

## Definition of done

- [x] Claimed: the first commit adds this file in `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31.

- **PR:** #34 (`feat/r9h-manager-violation-rates`)
- **Built:** after a run writes the building records, two queries in D1 update the rate of every manager and delete managers who no longer have a registered building.
- **Verification:** `make check` and `make test` pass. On a copy of the full data with spoiled, missing and extra rows, all 61,577 rates equal the importer's after the refresh. Each query took about one second.
- **Reviews:** one for correctness, and one for readability and prose. The first found that the dry-run test could not fail, which is fixed.
- **Migration:** `0009` was applied to the live database on 2026-12-31, with the owner's yes.
- **Not covered:** the step has not run on Cloudflare.
