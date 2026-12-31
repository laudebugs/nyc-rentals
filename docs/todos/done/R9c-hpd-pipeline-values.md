# R9c: Make the daily HPD pipeline write the importer's values

| Field | Value |
|---|---|
| ID | `R9c` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R2d, R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `fix/r9c-hpd-pipeline-values` |
| PR title | `fix(ingest): make the daily hpd pipeline write the importer's values` |
| Size | L |
| PR | #24 |

## Goal

The daily `hpd-building-record` pipeline rewrites `building_record`, 40 buildings a day. Make it write the values that `scripts/ingest/ingest_building_record.mjs` writes, so that it cannot spoil the rows that `R2d` loaded.

## Context

- `R2d` filled the live table with correct rows for 172,630 buildings.
- `R9a` added the pipeline. Its tests answered every request with ready-made rows, so no test saw a wrong column or a missing filter.

## Scope

**In scope:**
- Heat complaints: ask for `received_date`, count only heat and hot water, and count each complaint once.
- Buildings outside the HPD register: `hpd_registered = 0` and NULL counts.
- Bedbugs: take the year from the end of the filing period, and read every report of the batch.
- Match city rows to buildings as the importer does: HPD building ID, then BBL, then borough, block and lot.
- Check the columns that the other pipelines ask for against the city's published schemas, and correct them.

**Out of scope:**
- Any change to the live database.
- How many buildings a run covers, and how the other pipelines page through their data.

## Target files

| File | Change |
|---|---|
| `src/worker/ingest/hpd-building-record.ts` | (new) the pipeline, moved out of `pipelines.ts` and corrected |
| `src/worker/ingest/pipeline-helpers.ts` | (new) the helpers that both files need |
| `src/worker/ingest/pipelines.ts` | (edit) correct the Housing Connect columns |
| `test/worker/fake-city-data.ts` | (new) runs each city query on real rows, and rejects unknown columns |
| `test/worker/hpd-building-record.test.ts` | (new) one test per fault, and a comparison with the importer |
| `test/worker/admin-ingest.test.ts` | (edit) use the fake city server |
| `test/worker/sqlite-d1.ts` | (edit) one helper that applies every migration |

## Steps

- [x] Build the fake city server on SQLite.
- [x] Correct the pipeline, with a test for each fault.
- [x] Compare a run on live city data, written to a scratch database, with the rows that `R2d` loaded.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Registered building with no violations or complaints | Counts of 0 |
| Building outside the HPD register | NULL counts, never 0 |
| One complaint with several problem rows | Counts once |
| City row whose BBL is `0` or unknown | Matched by HPD building ID, or by borough, block and lot |
| City row whose HPD building ID belongs to another building | Counts for that other building only |
| More city rows than one request returns | The run fails; it never writes a short count |

## Acceptance criteria

- The pipeline and the importer give equal rows for the same city data.
- Each fault has a test that fails without its fix.

## Tests

- Vitest in `test/worker/`, with rows held in SQLite.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md`.

## Risks and open questions

- `0006_ingestion_runs.sql` reached the live database at 21:17 UTC on 2026-12-31, so the cron runs from 07:00 UTC on 2027-01-01. Until this merges, the HPD pipeline fails before it writes, and the Housing Connect one writes unit counts of 0.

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

- **PR:** #24 (`fix/r9c-hpd-pipeline-values`)
- **Heat complaints:** the query uses `received_date`, keeps heat and hot water only, and counts each complaint once. BBL 1020387501 gives 8, the same as the row that `R2d` loaded.
- **Register:** a building without an HPD ID gets `hpd_registered = 0` and NULL counts.
- **Bedbugs:** the year comes from `filling_period_end_date`. The old limit of 200 rows cut off reports: the largest batch has 1,892. A run now asks for up to 5,000 rows, and fails if it gets that many.
- **Matching:** the BBL alone gave a wrong violation count for 3 of 600 sampled buildings. The pipeline now matches as the importer does.
- **Other pipelines:** every column that they ask for was checked against the published schemas. Housing Connect asked for seven that do not exist, so it would have stored unit counts of 0 and no address. It now reads the `applied_income_ami_*` columns. ACRIS and Citi Bike were right.
- **Reviews:** three fresh reviewers looked at correctness, standards and readability. Their findings are fixed in two commits, and a second, lighter review followed.
- **Verification:** `make check` and `make test` pass. Each fault was put back in turn, and a test failed each time. The pipeline ran on live city data for 1,200 buildings, 910 of them registered, and wrote to a scratch database. Every row equals the one that `R2d` loaded.
- **Not covered:**
  - The pipeline has not run on Cloudflare.
  - A run covers 40 buildings, so a full pass takes over 11 years at one run a day.
  - Housing Connect reads 250 of 1,843 lotteries in no set order, and missed one of the two open ones. Its rows also have other IDs than the importer's, so a lottery can appear twice.
  - ACRIS dates have no time of day, and a run reads 50 deeds and then moves past that day. It skips the rest of a busy day.
  - The NYCHDC page no longer holds the list that its pipeline reads, so that pipeline finds nothing.
