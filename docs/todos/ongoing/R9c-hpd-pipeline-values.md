# R9c: Make the daily HPD pipeline write the importer's values

| Field | Value |
|---|---|
| ID | `R9c` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R2d, R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `fix/r9c-hpd-pipeline-values` |
| PR title | `fix(ingest): make the daily hpd pipeline write the importer's values` |
| Size | M |
| PR | — |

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

## Steps

- [ ] Build the fake city server on SQLite.
- [ ] Correct the pipeline, with a test for each fault.
- [ ] Compare a dry run on live city data with the rows that `R2d` loaded.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
