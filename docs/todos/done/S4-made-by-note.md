# S4: Say who made the app

| Field | Value |
|---|---|
| ID | `S4` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), section 5 |
| Depends on | — |
| ADRs | — |
| Branch | `feat/made-by-note` |
| PR title | `feat(web): say at the bottom of every page who made the app` |
| Size | S |
| PR | [laudebugs/nyc-rentals#45](https://github.com/laudebugs/nyc-rentals/pull/45) |

## Goal

A visitor sees who made the app and can reach the maker's own site.

## Context

- The owner asked for the note, with their name and a link to `laudebugs.me`.
- The map and two other pages fit the height of the window, so the note must not push their lists or their map out of view.

## Scope

**In scope:**
- One line at the bottom of every page.

**Out of scope:**
- Other links at the bottom, such as the terms page. The bar of pages has them.

## Target files

| File | Change |
|---|---|
| `src/web/components/AppPage.tsx` | (edit) the note, in the frame of every page |
| `src/styles/explorer.css` | (edit) its place and size |

## Steps

- [x] Add the note and look at every page.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A phone | The note is above the bar of pages, which does not cover it |
| A page as tall as the window | The list and the map stay in view |

## Acceptance criteria

- The note shows on every page, and its link leads to `https://laudebugs.me`.

## Tests

- The existing browser tests, which check contrast, sideways scrolling and the size of targets on each page.

## Verification

```sh
make check
```

## Definition of done

- [x] All checks pass, and the record below is filled in.

## Implementation Record

**Built 2026-12-31.** One line sits at the bottom of every page. The map is 20 pixels shorter than before on a wide screen, so that the page still fits its window.

**Tested.** All unit and browser tests pass. Eight pages were opened on real data in light and dark, five on a wide screen and three on a phone.

**Not tested.** No real phone was used.
