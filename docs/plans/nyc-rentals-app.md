# NYC Rentals — Interactive Building & Transit Explorer

- **Status:** Draft
- **Date:** 2026-12-31
- **Baseline:** `main` at `30f6cfe`, inspected 2026-12-31
- **Asked for by:** Laurence
- **Builds on:** [hosted-map.md](../guides/hosted-map.md), research corpus in `~/git/research/nyc-rentals` (2026-12-30), `recipes/nychdc-rerentals/` (2026-12-31)
- **Todos:** `R1`, `R2`, `R2b`, `R2c`, `R3`, `R4`, `R5`, `R6`, `R7a`, `R7b`, `R8`; `make todos PLAN=nyc-rentals-app` prints their state

## 1. Goal

Build an open, interactive NYC apartment-building explorer hosted on Cloudflare at `nyc-rentals.laudebugs.me`. Renters pick an area on a transit-rich map and filter buildings by rent benchmarks, owner scale (small landlords versus large portfolios), rent stabilization, and move-in timing. They can then contact a building's managing agent even when no unit is listed. Success means a renter can inspect any of New York City's 172,630 apartment buildings with transit overlays, see typical rents and upcoming availability, and reach the managing agent directly.

## 2. What the system does today

As of 2026-12-31, this repository contains the starter scaffold plus this merged plan and todo board (`main` at `30f6cfe`) with no application code yet.

The source research corpus lives locally in `~/git/research/nyc-rentals` (collected 2026-12-30):

- **`data/building-universe.jsonl`** (858,545 BBLs, 559 MB): This file joins every NYC tax lot from PLUTO to HPD Multiple Dwelling Registrations (173,654 buildings; 138,115 with a managing `Agent` name and mailing address; 0% phone or email) and RGB rent-stabilized lists (47,990 BBLs). Multi-family apartment buildings (3+ residential units) total **172,630** across all five boroughs (BK 78,894; QN 41,531; MN 26,735; BX 23,309; SI 2,161). Of those, 139,434 (80.8%) are HPD-registered, 112,229 (65.0%) name a managing agent, and 47,550 (27.5%) are rent-stabilized. **Gap:** coordinates (`latitude`, `longitude`) were omitted in Phase 1 and must be joined from PLUTO (`64uk-42ks`). PLUTO also has no BIN column; BIN comes solely from HPD registrations.
- **`data/listings/current.jsonl`** (1,521 listings across 22 sources, 1 snapshot): 679 records match a BBL (44.6%), including 180 condo lots keyed by `billingBbl`. Another 842 records have `bbl: null` because their sources omit house numbers. Across all records, 509 are operator-confirmed, 48 carry tenant `moveOutDate` (35 BBL-matched, 13 area-only, Jan 2027–Jul 2028), and 400+ carry future `availableDate`. Asking rent appears on 1,369 records (median \$4,000), `feesAsStated` on 12, `applyUrl` on 15, and `listerContact` on 272 (tagged by `listerRole`). **Data-quality flags:** 770 lack borough; 45 `uhomes` records carry a London HQ address and must be excluded from NYC map pins; some `availableDate` values are unparsed strings (`"now"`, `"asap"`).
- **`data/platforms.jsonl`** (312 verified rental platforms): 194 carry published business phone or email; 27 carry a public apply URL. Most rows are portals, classifieds, and community groups; the 21 developer-direct sites and matching property managers can join to HPD managing agents.
- **`shards/c2b-pilot50.jsonl`** (top 50 HPD managing agents, 10,413 buildings): 48/50 (96%) resolved to a published business phone (47) and/or email (32), plus `website` and `contactPageUrl` (no `applyUrl` column).
- **`scripts/find_available.py`, `match_bbl.py`, `lifecycle.py`, `collect_nychdc.py`**: Working collection, offline PAD BBL-matching, and episode-lifecycle scripts in the research corpus.
- **`recipes/nychdc-rerentals/`** (verified 2026-12-31): Declarative recipe (`recipe.json`, `openapi.json`, offline fixtures for all three pages) for NYCHDC's public Drupal 11 JSON API (`https://www.nychdc.com/api/re-rentals`). Live collection returned **27 active affordable re-rental buildings** (25/27 BBL-matched, 92.6%), all with rent ranges (\$537–\$4,414), transit notes, amenities, and remarketing PDFs. **Gap:** 4 of the 27 have no building record to attach to: 2 have no BBL (Beach Green Dunes III, 575 Exterior Street), and 2 have a BBL outside the 172,630 (Nehemiah Spring Creek 4B-2 and The Garnet).

## 3. What others do

Primary sources audited in the December 2026 research corpus:

- **StreetEasy** dominates active NYC listings and shows past unit history per building. It provides no public API, suppresses landlord-direct contacts on brokered listings, and focuses on live inventory rather than off-market building outreach.
- **JustFix Who Owns What** (`whoownswhat.justfix.org`) maps HPD-linked landlord portfolios, violations, and evictions per building, proving that HPD clustering distinguishes small landlords from large portfolios. It targets tenant organizing rather than rental search or transit-first discovery.
- **Katikati** (`laudebugs/katikati`, documented in [hosted-map.md](../guides/hosted-map.md)) runs an NYC map on Cloudflare Workers + R2 + PMTiles + MapLibre with MTA transit lines at under \$0.01 per 1,000 map views and zero runtime map-vendor keys.

**Opinion:** Listing-only portals leave a gap that this app can fill by pairing a building-first map (Who Owns What's universe and owner scale) with self-hosted transit overlays, forward-dated move-in signals, and published managing-agent contacts.

## 4. Decisions

Hard-to-reverse decisions receive an ADR (architecture decision record) in `docs/decisions/` during `R1` and `R2`.

- **D1. All-Cloudflare runtime at `nyc-rentals.laudebugs.me`.** A single Cloudflare Worker serves the Vite + React 19 + TypeScript SPA, the `/api/*` JSON routes backed by Cloudflare D1, and the `/map/*` byte-range route backed by Cloudflare R2. All remote deployments and remote D1 loads run through CI only (`project-policy.json`).
- **D2. Scope the searchable building universe to NYC apartment buildings (3+ residential units).** Indexing all 172,630 multi-family apartment buildings keeps D1 fast and under ~120 MB indexed while excluding 1–2 family houses. Match condo listings from `current.jsonl` using `COALESCE(billingBbl, bbl)` so all 180 condo-lot listings link cleanly to their building record. Store unmatched listings (`bbl: null`) in `listings` for an area-level feed rather than dropping them. Affordable buildings follow the same rule: they are searchable whatever their unit count, and one without a BBL is listed by address and borough.
- **D3. Join building coordinates from NYC Open Data PLUTO (`64uk-42ks`).** Offline ingestion fetches `bbl, latitude, longitude, nta` from PLUTO's public Socrata endpoint and merges them with `building-universe.jsonl` before loading D1.
- **D4. Self-hosted NYC map and full transit overlays via R2 + PMTiles + MapLibre.** Follow [hosted-map.md](../guides/hosted-map.md) with a dedicated `nyc-rentals-map` R2 bucket. Host `nyc.pmtiles`, `fontnik` glyphs, theme styles, and toggleable transit GeoJSON layers: MTA Subway lines and stations, MTA Bus routes, commuter rail (LIRR, Metro-North, PATH, Staten Island Railway), NYC Ferry terminals, and Citi Bike stations. Store station and stop coordinates in D1 for line and walking-radius filters.
- **D5. Classify owners and managing agents into explicit portfolio-scale tiers.** Compute normalized portfolio counts across all HPD-registered buildings to tag each building with an **owner tier** (`single-building`, `small: 2–5`, `mid-size: 6–20`, `large: 21+`) and a **managing-agent tier** (`self-managed / none`, `small: 1–5`, `mid-size: 6–25`, `large: 26–100`, `institutional: 100+`). Raw PLUTO `ownerName` understates portfolios where landlords use single-asset LLCs, so HPD managing-agent and head-officer grouping serves as the primary scale signal, labelled transparently in the UI.
- **D6. Transparent rent and payment context (observed, paid, and asking benchmarks).** Show **observed building asking rents** (mean, median, min, max by bedroom) and `feesAsStated` whenever a building has matched listings. For off-market buildings, show **Census ACS median gross rent paid** (by tract/NTA) alongside **StreetEasy neighborhood asking-rent medians** and **HUD ZIP Fair Market Rents**, always labelled with metric type, source, and date. Never fabricate a building-specific rent estimate.
- **D7. Published business contacts only, with strict role attribution and application context.** Surface managing-agent phone, email, website, and contact page from `c2b-pilot50.jsonl` and matching property-manager entries in `platforms.jsonl`. Omit individual owners' HPD home addresses from D1 entirely. Always display `listerRole` (`broker`, `manager`, `lister`, `owner`) on listing contacts, and show building application context (`isCondo`, `bldgClass`, `rgbStabilized`, `applyUrl` when published) so renters know how to apply even off-market.
- **D8. User-initiated outreach and local-first advance move-in planner in v1.** The "Contact Agent" flow generates a pre-filled inquiry (target move-in month, bedroom count, rent question) that users can copy or send via their own email client (`mailto:`), dialer (`tel:`), or the official leasing portal. The app never sends automated emails on behalf of users. Saved buildings, target move-in months, and upcoming availability dates persist in browser `localStorage` in v1 without requiring sign-up. Renters can also compare up to four homes side by side in v1. Accounts, synced lists, and email sent for the user stay out of v1; the design canvas shows them as a later direction.
- **D9. The building record ships in v1; other public signals and the scheduled refresh follow in phase 2.** `R2c` ingests open HPD violations (`wvxf-dwi5`), heat and hot water complaints (`ygpa-z7cr`), and bedbug reports (`wz6d-d3jb`), because the building, rental, compare, and manager screens all show them. After the v1 explorer ships (`R1`–`R7b`), `R8` ingests optional signals by BBL/BIN (HPD litigations `59kj-x8nc`, DOB alteration permits `ipu4-2q9a`, marshal evictions `6z8x-wfk4`). A GitHub Actions scheduled workflow refreshes listing snapshots and runs a vendored episode-lifecycle script into D1 so lease-cycle history grows over time.
- **D10. Declarative site recipes for repeatable listing collection.** Store each verified public rental source as a declarative JSON bundle under `recipes/<site-id>/` (`recipe.json`, `openapi.json`, and `fixtures/`), mirroring the `oddposition`/`harmattan` pattern. `recipes/nychdc-rerentals/` is the first live bundle. Never ingest email-pattern guessers (LeadIQ, GetProspect) or scraped lead lists (HireRoger, BlueBook); verify every business contact on the operator's own site or an official `.gov` page.
- **D11. Direct-leasing directory, affordable pathways, building verification, and accessibility context.** Enrich buildings and entities (`R2b`, `R5`–`R7b`) with six renter-focused features:
  - **Rent Direct (No Broker):** Filter and Management Company Directory (`/managers/:slug`).
  - **Leasing portals & readiness:** Building-specific leasing portals and curated landlord Application Readiness checklists.
  - **Affordable pathways:** Official HPD and NYCHDC tags for Mitchell-Lama, Housing Connect, and NYCHDC Re-Rentals. Five of the 27 re-rental notices only refill a waiting list, so each building says "open now" or "waiting list only". Open lotteries come from `vy5i-a666` joined to buildings in `nibs-na6y`; keep only those whose end date has not passed, because "Active" rows include expired ones. NYCHA developments (`evjd-dqpz`) have no BBL, so v1 links to the NYCHA application instead of tagging buildings by guess.
  - **Verify Before You Apply:** Deep links to HPD Online (by HPD building ID), ACRIS, and DOB BIS (both by borough, block, and lot, since 19% of buildings have no BIN). Also ACRIS deed dates without party names, optional NY DPS submetering notices, and lister-vs-HPD-agent cross-checks. A name mismatch is worded as a question, because operators often list under a brand that differs from the registered agent.
  - **Accessibility & amenities:** Elevator, walk-up, or unknown, decoded from PLUTO `bldgClass`, alongside operator accessibility links and amenity tags.
  - **Borough rent trends:** YoY rent-trend and seasonality hints from StreetEasy monthly CSVs in the Move-In Shortlist.

## 5. Order of work

| Todo | Scope | Depends on | Size |
|---|---|---|---|
| `R1` | Bootstrap Cloudflare Worker + Vite + React 19 + D1 skeleton, `wrangler.jsonc` (`nyc-rentals.laudebugs.me`), CI path updates, ADR `0001`, and `Makefile` gates | None | M |
| `R2` | Build modular ingestion pipeline (PLUTO lat/lon, `billingBbl` condo join, owner/agent tiers, business contacts, cleaned listings), ADR `0002`, and D1 schema | `R1` | M |
| `R2b` | Build declarative site-recipe runner (`recipes/nychdc-rerentals/`), direct-leasing & application-policy tables, HPD affordable/Mitchell-Lama/PQL pathways, amenities, and ACRIS/DPS freshness | `R2` | M |
| `R3` | Ingest full NYC transit layers (Subway, Bus, LIRR/Metro-North/PATH/SIR, Ferry, Citi Bike) and rent benchmarks (ACS rent paid, StreetEasy medians + YoY trends, HUD FMR) | `R2b` | M |
| `R2c` | Ingest the building record: open violations, heat and hot water complaints, and bedbug reports | `R3` | M |
| `R4` | Stand up self-hosted R2 + PMTiles + MapLibre map stack (`/map/*`, `fontnik` glyphs script, styles, transit overlays, `MAP` binding) per `hosted-map.md` | `R1`, `R3` | M |
| `R5` | Implement D1 REST API (`/api/buildings`, `/api/buildings/:bbl`, `/api/managers/:slug`, `/api/affordable`, `/api/listings/area`, `/api/transit`, `/api/meta`) with full filter support | `R2b`, `R2c`, `R3` | M |
| `R6` | Build interactive Map + Building Explorer UI (split map/list, transit mode toggles, Rent Direct / Affordable / owner-scale filters, Management Company map view, list fallback) | `R4`, `R5` | M |
| `R7a` | Build Building Detail Drawer & Agent Inquiry Composer (application readiness, leasing portals, Verify Before You Apply panel, amenities/accessibility, `mailto:`/`tel:`/copy) | `R5`, `R6` | M |
| `R7b` | Build Move-In Shortlist & Advance Planner (`localStorage` target move-in months, borough YoY rent trends, forward-dated `availableDate`/`moveOutDate` view, outreach tracking) and four-home Compare | `R7a` | M |
| `R8` | Phase 2: Ingest NYC Open Data building signals (HPD litigations, DOB permits, evictions) and GitHub Actions scheduled listing refresh | `R2`, `R7b` | M |

## 6. Risks and open questions

- **Single-asset LLCs mask large portfolios:** In PLUTO, 140,426 apartment buildings appear under unique 1-building `ownerName` strings. As decided in `D5`, `R2` computes portfolio size by normalized HPD managing agent and head officer alongside raw `ownerName`, and shows both in the UI.
- **Agent phone/email coverage beyond top 50:** Joining `c2b-pilot50.jsonl` and matching property managers in `platforms.jsonl` covers 10,000+ buildings immediately, while smaller buildings often have HPD name and business mailing address only. The UI handles mailing-address-only buildings gracefully rather than hiding them.
- **D1 viewport query performance at citywide zoom:** Viewport queries over 172,630 buildings need a spatial bucket index (`lat_bucket`, `lon_bucket`) and server-side clustering at low zoom (`z < 14`), switching to individual building pins at neighborhood zoom (`z >= 14`).
- **Owner approvals required before live cloud actions:** Per `docs/guidelines/stop-and-ask.md` and `docs/guides/hosted-map.md`, the executing agent must get explicit owner approval before provisioning remote resources. This covers creating the D1 database, creating the `nyc-rentals-map` R2 bucket, cutting and uploading the ~206 MB NYC PMTiles extract, and binding `nyc-rentals.laudebugs.me`.
- **Rent benchmark freshness:** ACS, StreetEasy aggregate CSVs, and HUD FMR tables update on different cadences; `R3` records every source date in `data_sources` and displays it beside each benchmark.
