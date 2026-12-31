# R7a: Build Building Detail Drawer and Agent Inquiry Composer

| Field | Value |
|---|---|
| ID | `R7a` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D6, D7, D8, D11 |
| Depends on | R5, R6 |
| ADRs | None |
| Branch | `feat/r7a-building-detail-and-inquiry` |
| PR title | `feat(web): add the building detail drawer and agent inquiry` |
| Size | M |
| PR | — |

## Goal

Build the Building Detail Drawer and Agent Inquiry Composer so renters can inspect any listed or off-market apartment building, see its application type, owner scale, and rent context, and contact the managing agent directly.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D6 (observed asking vs. ACS rent paid vs. StreetEasy/HUD benchmarks), D7 (business contacts only, `listerRole` badge, building application context), D8 (user-initiated `mailto:`/`tel:`/copy inquiry).

## Scope

**In scope:**
- Building Detail Drawer (triggered from map pin or list card, deep-linkable via `/b/:bbl` or query param):
  - Header: address, borough/neighborhood, unit count, floor count (`numFloors`), year built, and building type (`Rental`, `Condo`, `Co-op`, `Elevator`, `Walk-up`, or not on file; unknown with 7+ floors reads "Likely"). Also shows affordable/NYCHA badges (`Rent-Stabilized`, `Mitchell-Lama`, `Housing Connect`, `NYCHDC Re-Rental`, `NYCHA`, `NYCHA, private manager`), accessibility link, amenity tags, and nearest transit walk times.
  - **Owner & Managing Agent Card:** portfolio size and tier badge (small landlord vs. large portfolio, building/unit counts, link to `/managers/:slug`), agent name, business mailing address, resolved phone/email/website, and building-specific leasing portals. Shows a **"Mortgage/REO Servicer — Not a Leasing Office"** badge when `isMortgageServicer` is true, without a person's name.
  - **Application Readiness & Contact Agent:** landlord application checklist (income multiple, guarantor rules, fees, pet policy where sourced; anything unsourced reads "Not stated" beside a labelled city norm) plus customizable inquiry composer (`mailto:`, `tel:`, Copy Message, official leasing portal). Never sends automated emails.
  - **Verify Before You Apply Panel:** one-click deep links to HPD Online (HPD building ID), ACRIS, and DOB BIS (borough, block, and lot). Shows stale HPD registration and a **"New deed filed"** note, optional NY DPS submetering notice, and a lister-vs-HPD-agent cross-check badge.
  - **Building Record Panel:** open violations, heat and hot water complaints, and bedbug reports from `R2c`, each with its date checked.
  - **Rent, Fees & Listings Panel:** active and forward-dated listings (`availableDate`, `moveOutDate`, `feesAsStated`, `applyUrl`, `listerRole`), AMI/bedroom counts, and observed rent summary. Adds a **16-year neighborhood rent sparkline** (`2010–2026`), borough "usually lower" season hint, 2024 ACS rent paid labelled as all sizes and long-term tenants, and how far the rent is over or under the ZIP SAFMR.

**Out of scope:**
- Move-In Shortlist (`R7b`), Phase 2 HPD/DOB building signals (`R8`), user accounts, server-side email sending.

## Target files

| File | Change |
|---|---|
| `src/web/components/BuildingDrawer.tsx` | (new) building/application profile, owner/agent card, listings, and rent context |
| `src/web/components/InquiryComposer.tsx` | (new) user-initiated email/phone/copy inquiry helper |
| `e2e/building-drawer.spec.ts` | (new) browser E2E tests (≤3 per PR policy) |

## Steps

- [x] Build `BuildingDrawer` consuming `/api/buildings/:bbl` with Application Readiness, Verify Before You Apply (HPD/ACRIS/DOB links, stale deed warning, DPS notice, lister cross-check), and off-market sections.
- [x] Build `InquiryComposer` generating clean `mailto:`, `tel:`, and clipboard text with a visible fallback textarea if clipboard access is denied.
- [x] Run `make-design-review`, unit tests, and Playwright E2E + a11y checks.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Off-market building with HPD business mailing address only | Shows mailing address, explains no public phone/email is on file, and links to web search for the management firm |
| Listing posted by a third-party broker | Clearly badged `Broker listing`, separate from the building's HPD managing agent |
| Condo or co-op building | Clearly badged `Condo` or `Co-op` so renters know units lease via individual owners/boards |
| `isMortgageServicer = true` or `new_deed_flag = 1` | Displays Mortgage/REO Servicer warning (suppressing leasing CTA wording) or the New deed filed note |
| Sparse or missing neighborhood `rentHistory` | Renders available points or omits sparkline cleanly with "Not enough history" note |
| `hpd_stale_flag = 1` or `listerMatchesAgent = false` | The first says the owner may have changed; the second says the names differ and to ask who signs the lease. Neither accuses anyone |

## Acceptance criteria

- Clicking any building opens its detail drawer with application context, rent benchmarks, transit, owner scale, and user-initiated agent contact actions.
- Passes `make-design-review`, unit tests, and real-browser verification.

## Tests

- Unit tests for `InquiryComposer` formatting, rent-benchmark labels, sparkline fallback, Application Readiness checklist, and Verify Before You Apply / Mortgage Servicer badges.
- ≤3 Playwright E2E tests covering off-market building inquiry, active listing `listerRole` badge, and keyboard drawer dismissal.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Risks and open questions

- None beyond browser clipboard permissions (covered by fallback textarea).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Dated 2026-12-31. Renters can open any building, see what is on file, and write to whoever rents out its homes.

- **PR:** #PRNUM (`feat/r7a-building-detail-and-inquiry`)
- **Options compared:**
  - A page of its own, as on the design canvas, loses the person's place on the map.
  - An overlay hides the pins that the person compares.
  - **Built:** a panel in the place of the list. The map stays in use beside it. On a phone it fills the page, in the order of the canvas's phone board.
- **Delivered:**
  - **Panel:** opens from a pin, a row or a link (`/?building=<BBL>`). Escape and the Back button close it.
  - **Inquiry:** writes an email, a text message or a message to copy. The person sends it. A question about another company's listing goes to that company, never to the manager.
  - **Checks:** city record links, a new deed, an old registration, and names that differ. Each one is a question.
  - **Rents:** asking rents by size, voucher limits, yearly history and the cheaper season, each with its source.
- **API faults fixed on the way, each with a test:**
  - Contacts of property managers were hidden, because the API knew only class names that the data never uses.
  - "Rent paid" came from the first census tract of the borough. It now shows only for a whole borough, and the data has no such figure yet.
  - "UNAVAILABLE OWNER" counted as a landlord with 5,259 buildings.
- **Reviews:** Four fresh reviewers looked at standards, the spec, readability and design. The worst fault: an edited message about one home stayed in the form when the person chose another broker's home. That and the other serious findings are fixed.
- **Verification:** `make check`, 223 unit tests and 43 browser tests pass. Seven real buildings were viewed in Chrome at widths from 320 to 1440 px, some of them in dark mode.
- **Not covered:**
  - No building shows violations, complaints or bedbugs, because the `building_record` table is empty.
  - The data holds no neighborhood for a building, so the rent history is for the borough.
  - Mailing addresses stay hidden for about 20,000 firms that nobody researched. Some look like home addresses.
  - The search filter "Large portfolios" still counts buildings without an owner's name as large. The data needs a new import.
  - The Department of Buildings site blocks automated visits, so its link was not opened.
  - Nobody has tried a real phone, mobile Safari or a screen reader.
