# R7b: Build Move-In Shortlist and Advance Planner

| Field | Value |
|---|---|
| ID | `R7b` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D8 and D11 |
| Depends on | R7a |
| ADRs | None |
| Branch | `feat/r7b-move-in-shortlist` |
| PR title | `feat(web): add local move-in shortlist and advance availability planner` |
| Size | M |
| PR | [laudebugs/nyc-rentals#35](https://github.com/laudebugs/nyc-rentals/pull/35) |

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

- [x] Implement `src/web/state/shortlist.ts` with corrupt-payload recovery.
- [x] Build `ShortlistPanel.tsx` and wire Save buttons in `BuildingDrawer`.
- [x] Add unit tests and verify reload persistence in a real browser.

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

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31. Renters can save buildings in their browser, plan them by month, and compare up to four.

- **PR:** [laudebugs/nyc-rentals#35](https://github.com/laudebugs/nyc-rentals/pull/35) (`feat/r7b-move-in-shortlist`)
- **Delivered:**
  - **Save:** a bookmark on each row of the list, and a button in the building's details that then asks for the month.
  - **By month:** a page at `/saved`. Each month shows the borough's cheaper season and how asking rents moved. Each building shows how many homes open by then, the outreach step and a note.
  - **Compare:** up to four buildings, each with one home that stands for it. The lowest rent stands first, until the person picks another home.
  - **CSV:** a download that a spreadsheet cannot run as a formula.
  - **Undo:** a removed building comes back with its notes, from any page.
- **Edge cases:** Damaged storage gives an empty list. A fifth building in Compare is refused beside its own box. Saving twice updates the entry. A browser that blocks storage gets a warning.
- **API fault fixed on the way, with a test:** a building's details also listed homes that are no longer for rent.
- **Differs from the plan:** The rent trend is for the borough, because the data holds no neighborhood for a building.
- **Reviews:** Two fresh reviewers looked at behaviour with the spec, and at readability. The worst fault: a new month moved the row and dropped the keyboard. All serious findings are fixed.
- **Verification:** `make check`, 362 unit tests and 51 browser tests pass. Real buildings were viewed in Chrome, light and dark, at desktop and phone widths.
- **Not covered:**
  - The stored list has a version number that nothing reads yet, so there is no migration to test.
  - Each building shows counts of homes, not a list of move-out dates.
  - Nobody has tried a real phone, mobile Safari or a screen reader.
