# R9i: List the data that is loaded by hand on the admin page

| Field | Value |
|---|---|
| ID | `R9i` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D12 |
| Depends on | R9b |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r9i-hand-loaded-data` |
| PR title | `feat(admin): list the data that is loaded by hand` |
| Size | S |
| PR | — |

## Goal

The admin page names everything that fetches data, so nobody takes a load by hand for one that refreshes itself.

## Context

- The page lists the scheduled jobs from the database, so a new job shows up by itself.
- Scripts load ten more kinds of data. The page showed seven of them among the refreshed datasets, and three not at all.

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

- [ ] Add the list and the table, with a test that reads the import scripts.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
