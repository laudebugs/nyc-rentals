# NYC Rentals — Interactive Building & Transit Explorer

- **Status:** Draft
- **Date:** 2026-12-31
- **Baseline:** `main` at `1ab6229`, inspected 2026-12-31
- **Asked for by:** Laurence
- **Builds on:** [hosted-map.md](../guides/hosted-map.md), research corpus in `~/git/research/nyc-rentals` (2026-12-30)
- **Todos:** `R1`, `R2`, `R3`, `R4`, `R5`, `R6`, `R7`, `R8`; `make todos PLAN=nyc-rentals-app` prints their state

## 1. Goal

Build an open, interactive NYC apartment building explorer hosted on Cloudflare at `nyc-rentals.laudebugs.me`. Renters pick an area on a transit-rich map, filter buildings by rent benchmarks, owner scale (small landlords versus institutional portfolios), rent stabilization, and move-in timing, and contact a building's managing agent even when no unit is currently listed. Success means a renter can inspect any of New York City's 172,630 multi-family buildings on a self-hosted map with subway and ferry overlays, see typical rents and active or forward-dated listings, and reach the managing agent in one click.

## 2. What the system does today

As of 2026-12-31, this repository contains only the starter scaffold (`main` at `1ab6229`) with no application code or Cloudflare configuration.

The source research corpus lives locally in `~/git/research/nyc-rentals` (collected 2026-12-30):

- **`data/building-universe.jsonl`** (858,545 BBLs, 559 MB): Every NYC tax lot from PLUTO joined to HPD Multiple Dwelling Registrations (173,654 buildings; 138,115 with a managing `Agent` name and mailing address; 0% phone or email) and RGB rent-stabilized lists (47,990 BBLs). Multi-family buildings (3+ units) total **172,630** across all five boroughs (BK 78,894; QN 41,531; MN 26,735; BX 23,309; SI 2,161), of which 139,434 (80.8%) are HPD-registered, 112,229 (65.0%) name a managing agent, and 47,550 (27.5%) are rent-stabilized. **Gap:** coordinates (`latitude`, `longitude`) were omitted in Phase 1 and must be joined from PLUTO (`64uk-42ks`).
- **`data/listings/current.jsonl`** (1,521 listings across 22 sources, 1 snapshot): 679 BBL-matched (44.6%), 509 operator-confirmed, 48 forward-dated with tenant `moveOutDate` (Jan 2027–Jul 2028), and 400+ with future `availableDate`. 1,369 carry rent (median \$4,000); 272 carry lister contacts tagged by `listerRole`. **Data-quality flags:** 770 lack borough; 45 `uhomes` records carry a London HQ address and must be excluded from NYC geo views; some `availableDate` values are unparsed strings (`"now"`, `"asap"`).
- **`data/platforms.jsonl`** (312 verified rental platforms): 194 carry published business phone or email; 27 carry a public apply URL.
- **`shards/c2b-pilot50.jsonl`** (top 50 HPD managing agents, 10,413 buildings): 48/50 (96%) resolved to a published business phone (47) and/or email (32), plus website and contact page.
- **`scripts/find_available.py`, `match_bbl.py`, `lifecycle.py`**: Working collection, offline PAD BBL-matching, and episode-lifecycle scripts.

## 3. What others do

Primary sources audited in the December 2026 research corpus:

- **StreetEasy** dominates active NYC listings and shows past unit history per building, but provides no public API, suppresses landlord-direct contacts on brokered listings, and focuses on live inventory rather than off-market building outreach.
- **JustFix Who Owns What** (`whoownswhat.justfix.org`, as of December 2026) maps HPD-linked landlord portfolios, violations, and evictions per building, proving that HPD registration clustering surfaces big versus small owners, though it is built for tenant organizing rather than rental search or transit-first discovery.
- **Katikati** (`laudebugs/katikati`, documented in [hosted-map.md](../guides/hosted-map.md)) runs an NYC map on Cloudflare Workers + R2 + PMTiles + MapLibre with MTA transit lines at under \$0.01 per 1,000 map views (December 2026) and zero runtime map-vendor keys.

**Opinion:** Combining a building-first map (Who Owns What's universe + owner scale) with self-hosted transit overlays, forward-dated move-in signals, and published managing-agent contacts fills a real gap left by listing-only portals.

## 4. Decisions

Hard-to-reverse decisions will also receive an ADR (architecture decision record) in `docs/decisions/` during `R1`–`R2`.

- **D1. All-Cloudflare runtime at `nyc-rentals.laudebugs.me`.** A single Cloudflare Worker serves the Vite + React 19 + TypeScript SPA, the `/api/*` JSON routes backed by Cloudflare D1, and the `/map/*` byte-range route backed by Cloudflare R2. Deployments go through CI only (`project-policy.json`).
- **D2. Scope the searchable building universe to multi-family buildings (3+ residential units) plus HPD-registered 1–2 family rentals.** Indexing ~172,630 multi-family buildings (plus ~34k HPD-registered 1–2 family rentals, ~207k rows total) keeps D1 fast and under ~150 MB indexed, while excluding ~560k owner-occupied 1–2 family homes that are exempt from HPD registration.
- **D3. Join building coordinates from NYC Open Data PLUTO (`64uk-42ks`).** Offline ingestion fetches `bbl, latitude, longitude, nta` from PLUTO's public Socrata endpoint and merges them with `building-universe.jsonl` before loading D1.
- **D4. Self-hosted NYC map and transit overlays via R2 + PMTiles + MapLibre.** Follow [hosted-map.md](../guides/hosted-map.md) with a dedicated `nyc-rentals-map` R2 bucket holding `nyc.pmtiles`, glyphs, theme styles, and MTA subway lines, subway stations, and NYC Ferry GeoJSON layers. Store station coordinates in D1 so users can filter buildings by subway line and walking radius.
- **D5. Classify owners and managing agents into explicit portfolio-scale tiers.** Compute normalized portfolio counts across all HPD-registered buildings and tag each building with both an **owner tier** (`single-building`, `small: 2–5`, `mid-size: 6–20`, `large: 21+`) and a **managing-agent tier** (`self-managed / none`, `small: 1–5`, `mid-size: 6–25`, `large: 26–100`, `institutional: 100+`). Raw PLUTO `ownerName` understates portfolios where landlords use single-asset LLCs, so HPD managing-agent and head-officer grouping serves as the primary scale signal, labelled transparently in the UI.
- **D6. Two-tier rent transparency (observed vs. benchmark).** Display **observed building rents** (mean, median, min, max by bedroom count) from `current.jsonl` and future snapshots whenever a building has matched listings. For buildings without active listings, display **neighborhood and ZIP rent benchmarks** ingested from public StreetEasy aggregate market CSVs and HUD Fair Market Rents, always labelled with source, granularity, and date. Never fabricate a building-specific rent estimate.
- **D7. Published business contacts only, with strict role attribution.** Surface managing-agent phone, email, website, and apply URL from `c2b-pilot50.jsonl`, `platforms.jsonl` name/domain joins, and future audited entity-resolution passes. Keep HPD individual owners' home mailing addresses out of public views. Listing contacts from `current.jsonl` always display their `listerRole` (`broker`, `manager`, `lister`, `owner`) and never overwrite building-owner records.
- **D8. User-initiated outreach and local-first move-in shortlist in v1.** The "Contact Agent" flow generates a pre-filled inquiry (target move-in month, bedroom count, rent question) that opens the user's own email client (`mailto:`), dialer (`tel:`), copy button, or official leasing portal — the app never sends automated emails on behalf of users. Saved buildings and outreach notes persist in browser `localStorage` in v1 so renters can explore without signing up.
- **D9. Layer public NYC Open Data health and availability signals by BBL/BIN.** In Phase 2 (`R8`), ingest open HPD Class B/C violations (`wvxf-dwi5`), HPD litigations (`59kj-x8nc`), DOB alteration permits (`ipu4-2q9a`), and marshal evictions (`6z8x-wfk4`) into D1, and schedule periodic `find_available.py` + `lifecycle.py` snapshots to build lease-cycle history for advance move-in planning.

## 5. Order of work

| Todo | Scope | Depends on | Size |
|---|---|---|---|
| `R1` | Bootstrap Cloudflare Worker + Vite + React 19 + D1 + R2 skeleton, `wrangler.jsonc` (`nyc-rentals.laudebugs.me`), and `Makefile` code/test gates | None | M |
| `R2` | Build offline ingestion pipeline (PLUTO lat/lon join, owner/agent portfolio tiers, contact merge, cleaned `current.jsonl` listings) and D1 schema/seed scripts | `R1` | M |
| `R3` | Ingest NYC transit layers (MTA subway lines/stations, NYC Ferry) and public rent benchmarks (StreetEasy neighborhood CSVs + HUD ZIP FMR) into R2 and D1 | `R2` | M |
| `R4` | Stand up self-hosted R2 + PMTiles + MapLibre map stack (`/map/*` range route, glyphs, styles, transit overlays) per `hosted-map.md` | `R1`, `R3` | M |
| `R5` | Implement D1-backed REST API (`/api/buildings`, `/api/buildings/:bbl`, `/api/transit`, `/api/meta`) with bbox, rent, owner-scale, stabilization, move-in date, and transit filters | `R2`, `R3` | M |
| `R6` | Build interactive Map + Building Explorer UI (split map/list, transit line toggles, filter bar, clustering, accessible list fallback) | `R4`, `R5` | M |
| `R7` | Build Building Detail Drawer, Agent Contact / Inquiry Composer, and Move-In Shortlist (`localStorage` watchlist + forward-dated availability view) | `R5`, `R6` | M |
| `R8` | Ingest NYC Open Data building health/turnover signals (HPD violations, DOB permits, evictions) and wire scheduled listing snapshot refresh | `R2`, `R7` | M |

## 6. Risks and open questions

- **Single-asset LLCs mask big owners:** In PLUTO, 140,426 multi-family buildings appear under unique 1-building `ownerName` strings, many of which are single-purpose LLCs sharing a head officer or managing agent. `R2` must compute portfolio size by normalized HPD managing agent and head officer as well as raw owner name, and show both in the UI.
- **Agent phone/email coverage beyond top 50:** Joining `c2b-pilot50.jsonl` and `platforms.jsonl` covers 10,000+ buildings immediately, while smaller buildings often have HPD name + mailing address only. The UI must handle "mailing address only / search leasing office" gracefully rather than hiding those buildings.
- **D1 viewport query performance at citywide zoom:** Querying 207k buildings on pan/zoom requires a spatial grid/tile-bucket index (`lat_bucket`, `lon_bucket`) and server-side clustering or capped viewport results at low zoom levels (`z < 14`), switching to individual building pins at neighborhood zoom (`z >= 14`).
- **Owner approvals required before live cloud actions:** Per `docs/guidelines/stop-and-ask.md` and `docs/guides/hosted-map.md`, creating the Cloudflare D1 database, creating the `nyc-rentals-map` R2 bucket, cutting/uploading the ~206 MB NYC PMTiles extract, and binding `nyc-rentals.laudebugs.me` require explicit owner confirmation when those todos execute.
- **Rent benchmark freshness:** StreetEasy aggregate CSVs and HUD FMR tables update monthly/annually; `R3` will record source dates in a `data_sources` metadata table and display them beside every benchmark.
