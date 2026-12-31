# R11: Compare Managers Beside a Map

| Field | Value |
|---|---|
| ID | `R11` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md) |
| Depends on | R10 |
| ADRs | None |
| Branch | `feat/managers-split-view` |
| PR title | `feat(web): compare managers in a table with a preview and a map` |
| Size | M |
| PR | [laudebugs/nyc-rentals#28](https://github.com/laudebugs/nyc-rentals/pull/28) |

## Goal

A renter who prefers one borough can find the managers with the most homes there, and read what each asks for without leaving the table.

## Scope

**In scope:** a second view on the page of managers with a table to sort, a filter by borough, and a preview with contacts, policies, buildings and a map. The list gets the same filter.

**Out of scope:** managers that rent only through brokers.

## Target files

| File | Purpose |
|---|---|
| `src/worker/api/managers.ts` | buildings and homes for each borough |
| `src/web/managers/search.ts` | (new) what the address bar holds, the filter and the order |
| `src/web/components/ManagerSplitView.tsx` | (new) the table and the preview |
| `src/web/components/ManagerDetails.tsx` | (new) the facts and map, shared with the page of one manager |

## Steps

- [x] Count buildings and homes by borough in the API.
- [x] Build the table and the preview.
- [x] Add the filter by borough, with the names of the counties.
- [x] Add tests.

## Options compared

- **The shared data table.** It brings check boxes, pages and column menus, which twenty-one rows do not need.
- **A small table of its own.** It has three columns to sort and a whole row to press. This is the one built.

## Edge cases

- A manager we cannot match to any building says "Not known", and leaves the table once a borough is chosen.
- A chosen manager with nothing in the new borough gives way to the first row.
- On a phone the preview takes the place of the table, and the Back button returns.
- A manager with more than 500 buildings gets a line that says only the largest are listed.
- On a phone, "Back to the table" leaves the preview in the browser's history, as the page of buildings does.

## Acceptance criteria

- The counts in the table match the buildings in the preview for each borough.
- The view, borough, order and manager survive a reload and a shared link.

## Implementation Record (2026-12-31)

- **Delivered:** the second view with its table, preview and map, the filter by borough in both views, and counts by borough from `/api/managers`.
- **Differs from the plan:** nothing.
- **Verified:** Vitest, with the counts tested against a real SQLite database, and browser tests of sorting, filtering, a reload, and the Back button on a phone. Looked at in light and dark, at 390, 1100 and 1440 pixels.
- **Left:** a test on a real phone.
