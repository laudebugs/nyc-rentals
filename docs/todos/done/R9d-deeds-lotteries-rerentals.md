# R9d: Read every deed, open lottery and re-rental in the daily pipelines

| Field | Value |
|---|---|
| ID | `R9d` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9a, R9c |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `fix/r9d-deeds-lotteries-rerentals` |
| PR title | `fix(ingest): read every deed, open lottery and re-rental` |
| Size | L |
| PR | #27 |

## Goal

Three of the scheduled pipelines report success but miss most of their data. Make each one read all of it, or fail.

## Context

- `R9c` corrected the HPD pipeline and found these three faults, which it left for later.
- `R2b` loaded the live rows with `scripts/ingest/ingest_enrichment.mjs`. A pipeline must update those rows, not add a second one for the same thing.

## Scope

**In scope:**
- ACRIS deeds: page within a day, by the date of the monthly extract and the document ID.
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
| `test/worker/city-pipelines.test.ts` | (new) tests for each fault, and for the importer's lottery rows |
| `test/worker/admin-ingest.test.ts` | (edit) serve the NYCHDC list from its new address |

## Steps

- [x] Correct each pipeline, with a test for each fault.
- [x] Run all three on live public data, writing to a scratch database.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| More deeds on one day than one request returns | All of them are read |
| A deed older than the one that is stored | The stored deed stays |
| A cursor from the version that skipped deeds | The pipeline starts again from its first day |
| A lottery that has ended, or that has the importer's old ID | `open_now = 0` |
| A lottery with several buildings | One row, with the units added up |
| A re-rental that the importer loaded | One row, which keeps its name, and its open and waiting-list values |
| A deed that the city publishes in a later month | It is read |
| An empty re-rental list, or one without a page count | The run fails |
| An empty lottery list while a stored lottery has not ended | The run fails |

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
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31.

- **PR:** #27 (`fix/r9d-deeds-lotteries-rerentals`)
- **Deeds:** the city publishes one extract a month, up to 5,700 deeds, and a few of them were recorded in earlier months. The pipeline pages by extract date (`good_through_date`) and document ID, 400 deeds a request and 4,800 a run. It skips deeds over 18 months old, and lots without a building in our tables.
- **Lotteries:** the pipeline asks for those that have not ended, and closes the others. Both writers use `hc:<lottery>`. The live row with the importer's old ID closes on the first run, and a new row replaces it. No migration is needed. The new row has no street address until the importer runs again.
- **Re-rentals:** the page now gets its list from `/api/re-rentals`, three pages of nine. The IDs are the importer's. An update keeps the name, the open and waiting-list values, and a link to the manager's own site, because a person read those in the notice.
- **Reviews:** one reviewer looked at correctness and one at readability. Their findings are fixed in one commit. A lottery with several buildings has no BBL, so it does not show on their pages. No such lottery is open now.
- **Verification:** each fault was put back in turn, and a test failed each time. All three pipelines ran on live data, writing to a scratch copy of the loaded database.
- **Not covered:**
  - The pipelines have not run on Cloudflare.
  - A re-rental that leaves the list stays open in our table.
  - A new re-rental counts as open, though its notice may offer only a waiting list. That was so for 5 of the 27 on 2026-12-31.
