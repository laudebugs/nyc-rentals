# R9f: Refresh every building's HPD record in each daily run

| Field | Value |
|---|---|
| ID | `R9f` |
| Status | `done` |
| Plan | [hpd-full-refresh](../../plans/hpd-full-refresh.md), D1 to D3 |
| Depends on | R9c |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9f-hpd-full-refresh` |
| PR title | `feat(ingest): refresh every building's hpd record each day` |
| Size | L |
| PR | #32 |

## Goal

One daily run of `hpd-building-record` refreshes all 172,630 buildings, with the values that `scripts/ingest/ingest_building_record.mjs` gives.

## Context

- [The plan](../../plans/hpd-full-refresh.md) compares four ways and gives Cloudflare's limits.
- `R9c` made the values right, at 40 buildings a run.

## Scope

**In scope:**
- Read the three city datasets whole, as CSV files, and match their rows to all buildings in memory.
- Write the counts only where they changed, and the dates for every building.
- Make a daily pipeline due in time for the next day's cron.

**Out of scope:**
- Any change to the live database, the cron or the Cloudflare plan.
- The other pipelines.

## Target files

| File | Change |
|---|---|
| `src/worker/ingest/hpd-building-record.ts` | (edit) read and write the whole city |
| `src/worker/ingest/runner.ts` | (edit) when a pipeline is due again |
| `src/worker/ingest/pipeline-helpers.ts` | (edit) read a CSV answer while it arrives |
| `test/worker/hpd-building-record.test.ts` | (edit) cut-off answers, a failed dataset, unchanged rows |
| `test/worker/fake-city-data.ts` | (edit) CSV answers |

## Steps

- [x] Measure the city's answers, and D1's count of written rows.
- [x] Change the pipeline and its tests.
- [x] Run it on live city data against a scratch database, and compare every row with the importer.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| An answer that arrives in pieces | Lines cut between two pieces are read whole |
| An answer that is cut off in a line, a dataset that is empty or half gone, or a line that the parser does not support | The run fails and writes nothing |
| One dataset fails | The run fails and writes nothing |
| A building whose counts did not change | New dates, and the counts are not rewritten |
| More buildings than one write holds | All are written |

## Acceptance criteria

- One run gives every row of `building_record` the run's date.
- The pipeline and the importer give equal rows for the same city data.
- A run stays within 15 minutes, 128 MB and 30 seconds of CPU time.

## Tests

- Vitest in `test/worker/`, with rows held in SQLite.

## Verification

```sh
make check
make test
```

## Docs to update

- The plan and ADR 0004.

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

- **PR:** #32 (`feat/r9f-hpd-full-refresh`)
- **Built:** one run asks for each city dataset once, as a CSV file, and handles its rows while they arrive. It writes the counts where they changed, and the dates for all 172,630 buildings.
- **Changed on the way:** the first version read JSON pages. It gave the right values, but it took five minutes and 111 MB of heap.
- **Schedule:** a daily pipeline was due 24 hours after its run ended, so it ran every other day. It is now due 23 hours after its run started, and a manual run does not move that. This holds for every pipeline.
- **Safety:** a run writes nothing when a dataset is empty, cut off in a line, or holds less than half of the stored total.
- **Verification:** `make check` and `make test` pass. The pipeline ran on live city data in Cloudflare's local runtime, against a scratch database with spoiled rows. It took 112 seconds, and every row equals the importer's. A replay of the same data with the final code, in a heap of 72 MB, gave the same result.
- **Reviews:** one for correctness and one for readability, then a lighter one of the fixes.
- **Not covered:**
  - The pipeline has not run on Cloudflare. The first run is at 07:00 UTC after the merge.
  - `/admin` still says "resumable batch sync". That text is in the database, so it needs a migration.
  - `entity_violation_rates` comes from the same counts, and only the importer fills it. The managers' rates now fall behind the buildings.
