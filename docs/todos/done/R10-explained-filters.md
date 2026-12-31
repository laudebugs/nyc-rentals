# R10: Explain the Filters and Keep Them in Place

| Field | Value |
|---|---|
| ID | `R10` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md) |
| Depends on | R9 |
| ADRs | None |
| Branch | `feat/explained-filters` |
| PR title | `feat(web): explain the filters and keep them in place` |
| Size | L |
| PR | [laudebugs/nyc-rentals#26](https://github.com/laudebugs/nyc-rentals/pull/26) |

## Goal

A renter who has never heard of Mitchell-Lama can use every filter, picks an amount instead of typing it, and never loses the filters or the map while the list of affordable homes scrolls.

## Context

- The owner asked for an "i" beside terms that are not widely known, a page that defines them, and a different sign for each tag.
- Number fields gave no hint of a sensible amount.
- On the page of affordable homes the filters and the map scrolled away.

## Scope

**In scope:** one list of terms behind the tags, the notes and the new `/terms` page; suggestions in every number field; the layout, icons and place field of the page of affordable homes.

**Out of scope:** the managers' pages.

## Target files

| File | Purpose |
|---|---|
| `src/web/terms/terms.ts` | (new) every term: its sign, a few words, its definition and source |
| `src/web/terms/{TermNote,TermTag}.tsx` | (new) the "i" note and the tag |
| `src/web/pages/TermsPage.tsx`, `src/routes/terms.tsx` | (new) the page of terms and map signs |
| `src/lib/number-suggestions.ts`, `src/components/SuggestField.tsx` | (new) amounts to pick |
| `src/web/pages/AffordablePage.tsx`, `src/web/components/PlaceField.tsx` | the fixed layout, the larger map, the nearest first |

## Steps

- [x] Collect the terms and check each definition against an official page.
- [x] Draw a sign for each tag.
- [x] Add suggestions to the number fields.
- [x] Rebuild the page of affordable homes.
- [x] Add tests.

## Options compared

- **Explain on hover, in a note that opens, or on a page only.** A hover does not work by touch, and a page alone takes people away from the filter. The note opens in place and links to the page.
- **A list that scrolls by itself, or a page with sticky parts.** On a wide screen the list scrolls by itself, so the filters and the map can fill the height. On a phone two scrolling parts would trap the finger, so only the map sticks, with a button back to the filters.

## Edge cases

- "45" is the start of $45,000, so it filters nothing yet.
- A building without a point on the map comes last when the list goes by distance.
- A window too low for two parts scrolls as one page.

## Acceptance criteria

- A tag, a note and the page of terms show the same sign and words for one term.
- The filters and the map stay in view while the list scrolls.
- Every note opens by touch and by keyboard, and closes with Escape.

## Implementation Record (2026-12-31)

- **Delivered:** the terms, tags, notes and `/terms` page from one list, suggestions in the number fields, and the new layout of the page of affordable homes with the nearest building first.
- **Differs from the plan:** on a phone the filters scroll away, and a button beside the map leads back to them.
- **Fixed on the way:** a building with an open lottery never got its tag, because the app read a mark that the city's records leave empty.
- **Verified:** Vitest and browser tests, light and dark, at 360, 390, 1280 and 1440 pixels. Definitions were read against the city's and state's pages, except the Rent Guidelines Board, whose site refused the request.
- **Left:** a test on a real phone, where the keyboard may cover the suggestions.
