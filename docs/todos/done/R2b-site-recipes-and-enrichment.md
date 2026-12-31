# R2b: Build declarative site-recipe runner and landlord/affordable/verification enrichment

| Field | Value |
|---|---|
| ID | `R2b` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10 and D11 |
| Depends on | R2 |
| ADRs | None |
| Branch | `feat/r2b-site-recipes-and-enrichment` |
| PR title | `feat(data): add declarative site-recipe runner, direct-leasing policies, and affordable pathways` |
| Size | M |
| PR | #10 |

## Goal

Add a reusable declarative site-recipe runner (starting with `recipes/nychdc-rerentals/`) and D1 enrichment tables for direct-leasing landlords, application policies, affordable/Mitchell-Lama pathways, elevator/accessibility attributes, and ACRIS deed freshness.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D10 defines declarative JSON recipes (`recipes/<site-id>/`); D11 defines the seven enrichment features derived from the synced corpus and NYC Property Management Directory sources.
- [recipes/nychdc-rerentals/recipe.json](../../../recipes/nychdc-rerentals/recipe.json): first verified live recipe (27 active NYCHDC re-rentals, 25/27 BBL-matched).

## Scope

**In scope:**
- D1 migration `migrations/0002_enrichment_tables.sql` adding `building_category` to `buildings` plus four enrichment tables:
  - `building_leasing_portals` (building-specific ProspectPortal, RentCafe, and operator leasing portals)
  - `entity_application_policies` (income multiple, guarantor policy, fees, pet policy, required docs, `accessibility_url`)
  - `affordable_pathways`: stores `is_mitchell_lama`, `is_housing_connect_pql`, `nychdc_rerental`, `is_nycha`, `nycha_privately_managed`, `extended_affordability`, AMI unit counts (`eli`/`vli`/`li`/`mi`/`mid`), and bedroom counts. Also stores nullable `bbl` with `address_raw`/`borough`/`zip`, lottery URL/closing date, and notice fields (`open_now`, `waiting_list`, `income_min`, `income_max`, `reserved_for`, `apply_email`, `apply_phone`, `notice_month`).
  - `building_attributes_and_freshness` (`amenities_json`, `last_deed_date`, `hpd_stale_flag`, `new_deed_flag`, optional `dps_submetered`, `dps_doc_url`)
- Decode PLUTO `bldgClass` into `building_category` in `scripts/ingest/pluto_geo.mjs`: `elevator` (`D*`, `R4`), `walk-up` (`C*`, `R2`, and `S*`, at most six homes above a shop), or `unknown` (every other class, such as `RM` and `RR`). Of the 172,630 buildings that gives 16,704, 146,029, and 9,897.
- Reusable recipe runner (`scripts/recipes/run-recipe.mjs`) that validates `recipes/<id>/recipe.json`, replays offline fixtures in tests, and runs live public HTTP collection (starting with `nychdc-rerentals`).
- Ingestion script (`scripts/ingest/ingest_enrichment.mjs`) loads `data/enrichment/direct-landlords.jsonl` (26 firms), `data/enrichment/building-leasing-portals.jsonl`, `data/enrichment/affordable-buildings.jsonl` (6,423 production BBLs, plus lotteries whose end date has not passed), and `data/enrichment/nycha-bbls.jsonl` (526 BBLs, 37 of them privately managed). It also loads `data/enrichment/mitchell-lama-managers.jsonl`, `data/enrichment/housing-connect-pql.jsonl`, `data/enrichment/acris-last-deed.jsonl` (`hpd_stale_flag`, `new_deed_flag`), and optional NY DPS submetering notices.
- Load all 27 re-rentals, including the 4 with no matching building, so none disappears from the affordable list. Read each notice PDF as well: only the PDF says whether homes are open or the building is refilling a waiting list, and what income qualifies.
- Enforce D7/D10 source allowlist: reject LeadIQ, GetProspect, HireRoger, and BlueBook URLs in validation tests.

**Out of scope:**
- Paid lead-broker contact scraping, automated guest-card form submissions, API routes (`R5`), and deed party names (they can name private owners, and D7 keeps those out of D1).

## Target files

| File | Change |
|---|---|
| `migrations/0002_enrichment_tables.sql` | (new) leasing portals, policies, affordable pathways, amenities, and ACRIS/DPS tables |
| `scripts/ingest/pluto_geo.mjs` | (edit) decode `bldgClass` into `building_category` (elevator, walk-up, or unknown) |
| `scripts/recipes/run-recipe.mjs` | (new) declarative site-recipe runner with offline fixture replay |
| `scripts/ingest/ingest_enrichment.mjs` | (new) direct-leasing, affordable pathway, and ACRIS deed freshness loader |
| `test/recipes/run-recipe.test.mjs` | (new) offline fixture replay and forbidden-source guard tests |

## Steps

- [x] Add `migrations/0002_enrichment_tables.sql` and update `bldgClass` elevator/walk-up decoding.
- [x] Implement `scripts/recipes/run-recipe.mjs` and verify offline replay against the three pages in `recipes/nychdc-rerentals/fixtures/`.
- [x] Implement `scripts/ingest/ingest_enrichment.mjs` with forbidden-source validation.
- [x] Add unit tests and validate against local D1.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Queens hyphenated house number (`137-39 45TH AVENUE`) | Preserved intact for PAD BBL matching (not treated as a range) |
| Fixture pages 1 to 3 | Returns 27 unique buildings and stops at `pagination.page-count` |
| Re-rental with no BBL, or a BBL outside the building universe | Stored in `affordable_pathways` with its address; no building row invented |
| Notice headed "Replenish Waiting List" (5 of 27) | `open_now = 0`, so no screen calls it open |
| Notice whose only homes are adapted for a disability | `reserved_for` names the disability |
| `bldgClass` of `RM`, `RR`, or empty | `building_category = 'unknown'`, never `walk-up` |
| Fees and amenities in swapped order in the description | Each line sorted by its content, so "Elevator" never lands in fees |
| Lottery marked `Active` with a past `lottery_end_date` | Left out |
| NYCHA BBL with `privately_managed = "YES"` | Tagged `is_nycha = 1` and `nycha_privately_managed = 1` |
| HPD production building with no open lottery or re-rental | Tagged on its building; never stored as a home to apply for |
| ACRIS `last_deed_date` within trailing 18 months | Sets `new_deed_flag = 1` (and `hpd_stale_flag = 1` if newer than HPD registration) |
| Record citing `leadiq.com`, `getprospect.com`, `hireroger.com`, or `thebluebook.com` | Rejected by validator |

## Acceptance criteria

- `run-recipe.mjs --fixture nychdc-rerentals` parses all 27 items across three pages with 0 network calls.
- Forbidden-source guard fails on data-broker/email-guesser URLs.

## Tests

- Unit tests covering NYCHDC three-page replay, unknown building classes, re-rentals without a building, NYCHA private-management tagging, `new_deed_flag`, Queens address preservation, stale HPD flagging, and forbidden-source rejection (≥16 cases).

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/layout.md`.

## Risks and open questions

- Confirming NY DPS submetering PDF index format; keep `dps_submetered` nullable so buildings without a parsed filing show no false positive.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **PR:** #10 (`feat/r2b-site-recipes-and-enrichment`)
- **Delivered:** `migrations/0002_enrichment_tables.sql` (`buildings.building_category`, `building_leasing_portals`, `entity_application_policies`, `affordable_pathways`, `building_attributes_and_freshness`), `decodeBuildingCategory` and case-insensitive `normalizeBorough` in `scripts/ingest/pluto_geo.mjs`, `scripts/recipes/run-recipe.mjs` (offline 3-page NYCHDC replay + live pagination with injectable fetch/sleep + notice PDF text parser + forbidden-source guard), `scripts/ingest/ingest_enrichment.mjs`, and 23 unit tests in `test/recipes/run-recipe.test.mjs`.
- **Verification:** `node scripts/recipes/run-recipe.mjs --fixture nychdc-rerentals` (27 unique items across 3 pages, 0 network calls), local D1 migration + enrichment seed smoke load, `make check`, and 108/108 Vitest tests passing.
