# R7: Build Building Detail Drawer, Agent Contact Composer, and Move-In Shortlist

| Field | Value |
|---|---|
| ID | `R7` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D6, D7, D8 |
| Depends on | R5, R6 |
| ADRs | None |
| Branch | `feat/r7-building-detail-and-shortlist` |
| PR title | `feat(web): add building detail drawer, agent inquiry helper, and move-in shortlist` |
| Size | M |
| PR | — |

## Goal

Give renters a complete Building Detail Drawer and Move-In Shortlist so they can inspect any building — listed or off-market — see its owner/agent portfolio scale, rent benchmarks, active or forward-dated listings, contact the managing agent with a pre-filled inquiry, and track target buildings for a future move-in month.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D6 (observed vs. benchmark rent labels), D7 (business contacts only, `listerRole` badge), D8 (user-initiated `mailto:`/`tel:`/copy inquiry and `localStorage` shortlist).

## Scope

**In scope:**
- Building Detail Drawer (triggered from map pin or list card, deep-linkable via `/b/:bbl` or query param):
  - Header: address, borough/neighborhood, unit count, year built, rent-stabilized badge, nearest subway lines & walk times.
  - **Owner & Managing Agent Card:** portfolio size & tier badge (small landlord vs. institutional manager, count of NYC buildings/units), agent name, business mailing address, and resolved phone / email / website / apply URL when available.
  - **Contact Agent / Ask About Rent & Availability:** customizable inquiry template (target move-in month, bedrooms, budget) with `mailto:`, `tel:`, Copy Message, and official Leasing Portal buttons.
  - **Rent & Listings Panel:** active listings and forward-dated move-out units (`availableDate`, `moveOutDate`, `listerRole` badge, source link), plus building observed rent summary and clearly labelled neighborhood/ZIP rent benchmarks when off-market.
- **Move-In Shortlist Drawer/Tab (`localStorage`):** save/remove buildings, set target move-in month, mark status (`Interested`, `Contacted`, `Replied`, `Toured`), add personal notes, and export shortlist as CSV.

**Out of scope:**
- User accounts/cloud sync, automated server-side email sending, HPD violations/DOB permits (`R8`).

## Target files

| File | Change |
|---|---|
| `src/web/components/BuildingDrawer.tsx` | (new) building profile, owner/agent card, listings, and rent benchmarks |
| `src/web/components/InquiryComposer.tsx` | (new) user-initiated email/phone/copy inquiry helper |
| `src/web/components/ShortlistPanel.tsx` | (new) local move-in planner and CSV export |
| `src/web/state/shortlist.ts` | (new) typed `localStorage` shortlist store |
| `e2e/building-drawer.spec.ts` | (new) browser E2E tests (≤3 per PR policy) |

## Steps

- [ ] Build `BuildingDrawer` consuming `/api/buildings/:bbl` with clear empty/off-market states.
- [ ] Build `InquiryComposer` generating clean `mailto:`, `tel:`, and clipboard text without automated sending.
- [ ] Build `shortlist.ts` and `ShortlistPanel` with move-in month grouping, status tracking, and CSV export.
- [ ] Run `make-design-review`, unit tests, and Playwright E2E + a11y checks.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Off-market building with HPD mailing address only (no phone/email) | Shows mailing address, explains no public phone/email is on file, and offers quick web-search link for the management firm |
| Listing posted by a third-party broker | Clearly badged `Broker listing`, separate from the building's HPD managing agent |
| Corrupt `localStorage` shortlist payload | Recovers gracefully to empty shortlist without crashing |

## Acceptance criteria

- Clicking any building opens its detail drawer with rent context, transit, owner scale, and agent contact actions.
- Renters can save buildings to a target move-in month, update outreach status, reload the page, and see their shortlist preserved.

## Tests

- Unit tests for `InquiryComposer` formatting and `shortlist.ts` persistence/recovery.
- ≤3 Playwright E2E tests covering off-market building inquiry, active listing role badge, and shortlist persistence.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (update status as milestones land).

## Risks and open questions

- None beyond standard browser clipboard permissions (provide visible fallback textarea if clipboard API is denied).

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
