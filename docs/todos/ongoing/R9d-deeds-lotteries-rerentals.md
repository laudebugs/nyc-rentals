# R9d: Read every deed, open lottery and re-rental in the daily pipelines

| Field | Value |
|---|---|
| ID | `R9d` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9a, R9c |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `fix/r9d-deeds-lotteries-rerentals` |
| PR title | `fix(ingest): read every deed, open lottery and re-rental` |
| Size | M |
| PR | — |

## Goal

Three of the scheduled pipelines report success but miss most of their data. Make each one read all of it, or fail.

## Context

- `R9c` corrected the HPD pipeline and found these three faults, which it left for later.
- `R2b` loaded the live rows with `scripts/ingest/ingest_enrichment.mjs`. A pipeline must update those rows, not add a second one for the same thing.

## Scope

**In scope:**
- ACRIS deeds: page within a day, by date and document ID.
- Housing Connect: read the open lotteries, close the others, and use one ID per lottery in both writers.
- NYCHDC re-rentals: read the list from `/api/re-rentals`, use the importer's IDs, and fail when the list is empty.

**Out of scope:**
- Any change to the live database.
- How many buildings the HPD pipeline covers in a run.

## Target files

| File | Change |
|---|---|
| `src/worker/ingest/pipelines.ts` | (edit) the three pipelines |
| `src/worker/ingest/pipeline-helpers.ts` | (edit) the date and ID helpers that several pipelines need |
| `scripts/ingest/ingest_enrichment.mjs` | (edit) one row and one ID per lottery |
| `test/worker/city-pipelines.test.ts` | (new) one test per fault |
| `test/worker/admin-ingest.test.ts` | (edit) serve the NYCHDC list from its new address |
| `test/recipes/run-recipe.test.mjs` | (edit) the importer's lottery rows |

## Steps

- [ ] Correct each pipeline, with a test for each fault.
- [ ] Run all three on live public data, writing to a scratch database.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| More deeds on one day than one request returns | All of them are read |
| A deed older than the one that is stored | The stored deed stays |
| A cursor from the version that skipped deeds | The pipeline starts again from its first day |
| A lottery that has ended, or that has the importer's old ID | `open_now = 0` |
| A lottery with several buildings | One row, with the units added up |
| A re-rental that the importer loaded | One row, which keeps its name, and its open and waiting-list values |
| An empty re-rental list | The run fails |

## Acceptance criteria

- Each fault has a test that fails without its fix.
- A run on live data gives every deed, open lottery and re-rental that the sources publish.

## Tests

- Vitest in `test/worker/`, with the fake city server from `R9c`.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md`.

## Risks and open questions

None.

## Definition of done

- [x] Claimed: first commit adds this file to `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
