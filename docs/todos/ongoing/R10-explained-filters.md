# R10: Explain the Filters and Keep Them in Place

| Field | Value |
|---|---|
| ID | `R10` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md) |
| Depends on | R9 |
| ADRs | None |
| Branch | `feat/explained-filters` |
| PR title | `feat(web): explain the filters and keep them in place` |
| Size | M |
| PR | None |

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

- [ ] Collect the terms and check each definition against an official page.
- [ ] Draw a sign for each tag.
- [ ] Add suggestions to the number fields.
- [ ] Rebuild the page of affordable homes.
- [ ] Add tests.

## Edge cases

- "45" is the start of $45,000, so it filters nothing yet.
- A building without a point on the map comes last when the list goes by distance.
- A window too low for two parts scrolls as one page.

## Acceptance criteria

- A tag, a note and the page of terms show the same sign and words for one term.
- The filters and the map stay in view while the list scrolls.
- Every note opens by touch and by keyboard, and closes with Escape.
