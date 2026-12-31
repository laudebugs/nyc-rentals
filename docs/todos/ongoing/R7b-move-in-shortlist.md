# R7b: Build Move-In Shortlist and Advance Planner

| Field | Value |
|---|---|
| ID | `R7b` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D8 and D11 |
| Depends on | R7a |
| ADRs | None |
| Branch | `feat/r7b-move-in-shortlist` |
| PR title | `feat(web): add local move-in shortlist and advance availability planner` |
| Size | M |
| PR | — |

## Goal

Add a local-first Move-In Shortlist so renters planning a move months ahead can save target buildings, group them by target move-in month, track agent outreach, and review upcoming move-out dates.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D8 specifies browser `localStorage` persistence with no sign-up wall in v1.

## Scope

**In scope:**
- Typed `localStorage` store (`src/web/state/shortlist.ts`) with schema validation and corrupt-payload recovery.
- Save/unsave button in `BuildingDrawer` and `BuildingList`.
- `ShortlistPanel.tsx`: groups saved buildings by target move-in month and shows upcoming `availableDate`/`moveOutDate` counts alongside the borough's "usually lower" season and neighborhood YoY rent-trend hints. Tracks managing-agent outreach (`Interested`, `Contacted`, `Replied`, `Toured`), personal notes, and CSV export.
- `ComparePanel.tsx`: compares up to four saved homes side by side on rent, fees, qualification policy (income multiple, guarantor rules, application fee, pet policy), distance from the voucher limit, size, floor count, walk to transit, elevator, building record, and contact. Missing values read "Not stated".

**Out of scope:**
- Cloud sync or user accounts, automated reminders.

## Target files

| File | Change |
|---|---|
| `src/web/state/shortlist.ts` | (new) typed `localStorage` shortlist store |
| `src/web/components/ShortlistPanel.tsx` | (new) move-in month planner and CSV export |
| `src/web/components/ComparePanel.tsx` | (new) side-by-side comparison of up to four homes |
| `src/web/components/BuildingDrawer.tsx` | (edit) add Save to Shortlist control |
| `test/web/shortlist.test.ts` | (new) store persistence, migration, and CSV export unit tests |

## Steps

- [ ] Implement `src/web/state/shortlist.ts` with corrupt-payload recovery.
- [ ] Build `ShortlistPanel.tsx` and wire Save buttons in `BuildingDrawer`.
- [ ] Add unit tests and verify reload persistence in a real browser.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Corrupt `localStorage` JSON | Recovers cleanly to empty shortlist without crashing |
| Fifth home added to Compare | Refused with a message to remove one first |
| Duplicate save of same BBL | Updates existing entry rather than duplicating |

## Acceptance criteria

- Renters can save buildings to a target move-in month, reload the page, and see their shortlist and outreach statuses preserved.

## Tests

- Unit tests for `shortlist.ts` CRUD, corrupt-storage recovery, CSV escaping, and `ComparePanel` qualification-policy rows (missing values render "Not stated").

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (update status as v1 completes).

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
