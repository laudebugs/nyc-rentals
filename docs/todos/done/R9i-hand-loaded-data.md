# R9i: List the data that is loaded by hand on the admin page

| Field | Value |
|---|---|
| ID | `R9i` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9b |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9i-hand-loaded-data` |
| PR title | `feat(admin): list the data that is loaded by hand` |
| Size | S |
| PR | [laudebugs/nyc-rentals#38](https://github.com/laudebugs/nyc-rentals/pull/38) |

## Goal

The admin page names everything that fetches data, so nobody takes a load by hand for one that refreshes itself.

## Context

- The page lists the scheduled jobs from the database, so a new job shows up by itself.
- Scripts load twelve more kinds of data. The page showed seven of them among the refreshed datasets, and five not at all.

## Scope

**In scope:**
- A table of the loads by hand, with the day of the last load and the script.

**Out of scope:**
- Turning these loads into scheduled jobs.

## Target files

| File | Change |
|---|---|
| `src/web/admin/hand-loads.ts` | (new) the list, and which table each source belongs in |
| `src/web/pages/AdminPage.tsx` | (edit) the table |
| `test/web/admin-hand-loads.test.ts` | (new) tests |

## Steps

- [x] Add the list and the table, with a test that reads the import scripts.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A load that records no day | Its row says `Not recorded` |
| A script that records a new dataset | The test fails until the page lists it |

## Acceptance criteria

- `/admin` shows every load by hand once, apart from the scheduled jobs.

## Tests

- Unit tests for the list and for sorting the sources.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md`

## Risks and open questions

- None.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31. The admin page lists the twelve loads by hand in a table of their own.

- **PR:** [laudebugs/nyc-rentals#38](https://github.com/laudebugs/nyc-rentals/pull/38) (`feat/r9i-hand-loaded-data`)
- **Delivered:** each row names the data, its last load, its freshness and its script. Three records that the daily violations job replaced are hidden.
- **Reviews:** One fresh reviewer read behaviour and readability. The worst fault: the list left out public housing, older deeds and Citi Bike. All findings are fixed.
- **Verification:** 367 unit tests, 51 browser tests and `make check-docs` pass. The table was viewed light at desktop width and dark at phone width.
- **Not covered:** five loads record no day, so the page cannot tell how old they are.
