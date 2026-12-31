# R9g: Close re-rentals that leave the list, and read what each notice offers

| Field | Value |
|---|---|
| ID | `R9g` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9d |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `fix/r9g-rerental-status` |
| PR title | `fix(ingest): close re-rentals that leave the list, and spot waiting lists` |
| Size | M |

## Goal

The page of affordable homes shows a NYCHDC re-rental as open only while its notice offers vacant homes.

## Context

- `R9d` reads the whole list, but it left two gaps: a re-rental that leaves the list stays open, and each new one counts as open.
- The list does not say what a re-rental offers. Only its PDF notice does.

## Scope

**In scope:**
- Close each re-rental that is no longer on the list, and its waiting list.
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
| `test/worker/city-pipelines.test.ts` | (edit) tests for each case |
| `test/worker/create-pdf.ts` | (new) a small PDF for the tests |
| `package.json` | (edit) add `unpdf`, a PDF reader that runs on Workers (MIT) |

## Steps

- [ ] Correct the pipeline, with a test for each case.
- [ ] Compare the notice reader with the 27 notices that a person read, and run the pipeline on live data in the Workers runtime.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A re-rental that leaves the list | Neither open nor a waiting list |
| One that comes back with the same notice | Its notice is read again |
| A notice that offers only a waiting list | `open_now = 0`, `waiting_list = 1` |
| A notice whose small print mentions a waiting list | It does not count as one |
| A notice that cannot be read, or offers neither | The stored row stays, no new row is added, and the run's summary names it |
| A list shorter than the total that the site gives | The run fails, and nothing closes |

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
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
