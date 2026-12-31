# R6: Build interactive Map and Building Explorer UI

| Field | Value |
|---|---|
| ID | `R6` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), Sections 1, 4, and 5 |
| Depends on | R4, R5 |
| ADRs | None |
| Branch | `feat/r6-map-and-building-explorer` |
| PR title | `feat(web): build the map and building explorer` |
| Size | M |
| PR | — |

## Goal

Build the split-pane Map and Building Explorer where renters pan to any NYC area, toggle transit layers, and filter apartment buildings by rent, owner scale, stabilization, transit line, and move-in window.

## Context

- [hosted-map.md](../../guides/hosted-map.md): pin positioning without React re-renders per frame, clustering, and list fallback for screen readers and map failures.
- [components.md](../../standards/components.md) and `AGENTS.md` rule 7: compare 2–3 layout options with `make-design` + `make-design-review` before building, and verify in a real browser.

## Scope

**In scope:**
- Responsive split layout (interactive MapLibre map + synchronized filterable building list; mobile map/list toggle).
- Transit layer controls (toggle Subway, Bus Local/SBS/Express, Commuter Rail, Ferry, and Citi Bike with dock capacity on hover; filter buildings by line and walking minutes).
- Filter bar: area/address search, rent range, `Under voucher limit` toggle (states the fiscal year, and that the housing agency sets the final amount), owner/agent scale chips (`Small landlords`, `Mid-size`, `Large portfolios`), floor count (min/max), and unit count. Adds `Rent Direct (No Broker)`, `Affordable` (AMI tier, Housing Connect, Mitchell-Lama, NYCHDC, NYCHA, NYCHA with a private manager), `Elevator`, `New deed filed`, and `Has direct agent contact` toggles plus target move-in month (`Now`, `1–3 months`, `3–6 months`, `All buildings`).
- Management Company Directory view (`/managers/:slug`): lists verified direct-leasing landlords and highlights all of a selected manager's NYC buildings on the map.
- Affordable homes view (`/affordable`): every open lottery and re-rental with AMI tier filter, rent/income range, open-now vs. waiting-list status, bedroom mix, age limit, adapted homes, and closing date. HPD production buildings appear on the map as a tag only, because the data does not show vacancies. Says how many buildings have no map point and links to Mitchell-Lama and NYCHA applications.
- Zero-rerender building pins and cluster markers badged by availability state (active listing, forward-dated move-out, off-market building).
- Compact "Area Listings & Upcoming Move-Outs" tab/section in the list pane surfacing unmatched (`bbl: null`) listings from `/api/listings/area`.
- URL query-string state sync and accessible list fallback if map tiles fail.

**Out of scope:**
- Building detail drawer and agent inquiry composer (`R7a`), move-in shortlist (`R7b`).

## Target files

| File | Change |
|---|---|
| `src/web/pages/ExplorerPage.tsx` | (new) split map + list explorer shell |
| `src/web/pages/ManagersPage.tsx` | (new) Management Company Directory and portfolio map highlight view |
| `src/web/pages/AffordablePage.tsx` | (new) affordable homes list and map |
| `src/web/components/FilterBar.tsx` | (new) rent, owner-scale, transit, and move-in filters |
| `src/web/components/BuildingMap.tsx` | (new) MapLibre view, transit toggles, and clustered pins |
| `src/web/components/BuildingList.tsx` | (new) accessible building list + unmatched area listings tab |
| `e2e/explorer.spec.ts` | (new) browser E2E tests (≤3 per PR policy) |

## Steps

- [x] Compare 2–3 UI layout options with `make-design` and `make-design-review`; record the winning option here.
- [x] Build `FilterBar`, `BuildingMap` (with `usePinPositions` and cluster zoom), `BuildingList`, and `ManagersPage` (`/managers/:slug`).
- [x] Wire URL search params to `/api/buildings`, `/api/managers`, `/api/listings/area`, and `/api/transit` with debounced viewport fetches.
- [x] Run real-browser verification and Playwright E2E + a11y checks.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Map tile load fails | Fallback banner appears; building list and filters keep working |
| Zero buildings match filter | Clear empty state with one-click filter reset |
| Rapid pan/zoom | In-flight API requests abort cleanly; no stale pins rendered |

## Acceptance criteria

- User can search an area, toggle all transit modes, filter by rent, Rent Direct, Affordable pathways, and small landlords vs. large portfolios, browse `/managers/:slug`, and click any building pin or list card.
- Passes `make-design-review`, automated a11y checks, and real-browser verification.

## Tests

- Component unit tests for filter state and URL serialization.
- ≤3 Playwright E2E tests covering map/list sync, owner-scale + transit filtering, and keyboard navigation.

## Verification

```sh
make check
make test
```

## Docs to update

- Record design comparison summary in this todo's Implementation Record.

## Risks and open questions

- Keeping pin rendering smooth on mobile Safari (`docs/standards/safari-apple-pwa.md` and `hosted-map.md`).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

Renters can now search the city on a map or in a list, filter it, and see who to call.

- **PR:** PRNUM (`feat/r6-map-and-building-explorer`)
- **Layout comparison:** The owner compared three directions on the design canvas. They chose A, a list to the right of a map. They added the manager directory from B, and the graph and filters from C.
- **Delivered:**
  - **Search page:** the map with groups, rents and transit lines, the list beside it, every filter in scope, and homes without a building in a second tab. The address bar holds the whole search. An opened building shows its manager with phone, email and leasing page.
  - **Affordable page:** open lotteries and re-rentals with rent, income limits, sizes, age limits and contacts. `scripts/ingest/nychdc-notice-facts.json` holds the facts that Claude read from 27 notices.
  - **Managers:** a directory of 21 companies that rent direct, and a page for each with its buildings on a map.
  - **API:** counts for all results, opening windows, and one home that must pass size, rent and voucher limit together. The search reads whole addresses.
- **Reviews:** Three fresh reviewers looked for bugs, unclear code and design faults. The worst fault: "2 beds" with "Under voucher limit" listed buildings on the price of a studio. That and the other serious findings are fixed.
- **Verification:** `make check`, 197 unit tests and 40 browser tests pass. A walk in Chrome on the full local data covered every page at 1440 and 390 px, and the search and affordable pages in dark mode.
- **Changed from the scope:**
  - The affordable page filters by household income instead of AMI band, because the re-rental notices name no band.
  - City-financed buildings carry their tag in the list, not on the pin.
  - The explorer has no "Decade built" or "Rent by opening date" graph.
- **Not covered:**
  - The data holds no neighborhood names, so a search for "Harlem" finds only streets.
  - Lines filter buildings for the subway and the Staten Island Railway only.
  - Nobody has tried a real phone, mobile Safari or a screen reader.
  - The map works only on a computer with the local tiles, until the `nyc-rentals-map` bucket and the remote database exist.
