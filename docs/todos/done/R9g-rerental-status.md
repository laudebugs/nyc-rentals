# R9g: Close re-rentals that leave the list, and read what each notice offers

| Field | Value |
|---|---|
| ID | `R9g` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9d |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `fix/r9g-rerental-status` |
| PR title | `fix(ingest): close re-rentals that leave the list, and spot waiting lists` |
| Size | M |

## Goal

The page of affordable homes shows a NYCHDC re-rental as open only while its notice offers vacant homes, and as a waiting list only while the notice offers one.

## Context

- `R9d` reads the whole list, but it left two gaps: a re-rental that leaves the list stays open, and each new one counts as open.
- The list does not say what a re-rental offers. Only its PDF notice does.

## Scope

**In scope:**
- When a re-rental leaves the list, mark it as neither open nor a waiting list.
- Read the notice of a new or changed re-rental to tell vacant homes from a waiting list.

**Out of scope:**
- The other facts in a notice, such as incomes, home sizes and adapted homes.
- `parseNoticeText` in the importer.

## Target files

| File | Change |
|---|---|
| `src/worker/ingest/nychdc-notice.ts` | (new) reads what a notice offers |
| `src/worker/ingest/pipelines.ts` | (edit) the re-rental pipeline |
| `src/worker/ingest/pipeline-helpers.ts` | (edit) download a file |
| `src/worker/api/search-buildings.ts`, `src/web/building/facts.ts` | (edit) a closed re-rental no longer marks its building |
| `test/worker/city-pipelines.test.ts` | (edit) tests for each case |
| `test/worker/create-pdf.ts` | (new) a small PDF for the tests |
| `package.json` | (edit) add `unpdf`, a PDF reader that runs on Workers (MIT) |

## Steps

- [x] Correct the pipeline, with a test for each case.
- [x] Compare the notice reader with the 27 notices that a person read, and run the pipeline on live data in the Workers runtime.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A re-rental that leaves the list | Neither open nor a waiting list, also in the building search and on the building's page |
| One that comes back with the same notice | It opens again as its notice says |
| A notice that offers only a waiting list | `open_now = 0`, `waiting_list = 1` |
| A notice whose small print mentions a waiting list | It does not count as one |
| A notice that cannot be read, or offers neither | The stored row stays, no new row is added, and the run's summary names it |
| A list with fewer different re-rentals than the total that the site gives | The run fails, and nothing closes |

## Acceptance criteria

- The reader agrees with a person on all 27 notices of 2026-12-31.
- Each case has a test that fails without its fix.

## Tests

- Vitest in `test/worker/`.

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
- [ ] `/writing-review` run on any prose (not run; the readability reviewer also read this file)
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31.

- **Notices:** the reader agrees with a person on all 27. The pipeline downloads a notice only when it is new or changed, or when its row was closed. A first run on an empty database read all 27 in about 4 seconds, and the next run took under one.
- **Closed re-rentals:** they lose both marks. The building search and the building's page now ignore them too.
- **Unread notices:** the row stays as it was, no new row is added, and the summary on `/admin` names the home. The next run tries again.
- **Dependency:** `unpdf` 3.1.0 (MIT) adds about 480 kB, compressed, to the Worker. It loads only when there is a notice to read.
- **Reviews:** one reviewer looked at correctness and one at readability. Their findings are fixed in one commit, except one that does not apply: the live rows all had the right status, so none needs a second reading.
- **Verification:** ten faults were put back in turn, and a test failed each time. The pipeline ran on live data in the local Workers runtime, with a scratch database.
- **Not covered:**
  - It has not run on Cloudflare.
  - The other facts in a notice are not read, so a new row has no incomes or home sizes.
  - `parseNoticeText` in the importer still marks a notice that offers both homes and a waiting list as not open.
