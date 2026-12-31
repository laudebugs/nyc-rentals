# R2b: Build declarative site-recipe runner and landlord/affordable/verification enrichment

| Field | Value |
|---|---|
| ID | `R2b` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10 and D11 |
| Depends on | R2 |
| ADRs | None |
| Branch | `feat/r2b-site-recipes-and-enrichment` |
| PR title | `feat(data): add declarative site-recipe runner, direct-leasing policies, and affordable pathways` |
| Size | M |
| PR | — |

## Goal

Add a reusable declarative site-recipe runner (starting with `recipes/nychdc-rerentals/`) and D1 enrichment tables for direct-leasing landlords, application policies, affordable/Mitchell-Lama pathways, elevator/accessibility attributes, and ACRIS deed freshness.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D10 defines declarative JSON recipes (`recipes/<site-id>/`); D11 defines the six enrichment features derived from the NYC Property Management Directory sources.
- [recipes/nychdc-rerentals/recipe.json](../../../recipes/nychdc-rerentals/recipe.json): first verified live recipe (27 active NYCHDC re-rentals, 25/27 BBL-matched).

## Scope

**In scope:**
- D1 migration `migrations/0002_enrichment_tables.sql` adding `building_category` to `buildings` plus four enrichment tables:
  - `building_leasing_portals` (building-specific ProspectPortal, RentCafe, and operator leasing portals)
  - `entity_application_policies` (income multiple, guarantor policy, fees, pet policy, required docs, `accessibility_url`)
  - `affordable_pathways` (`is_mitchell_lama`, `is_housing_connect_pql`, `is_nycha`, `nychdc_rerental`, lottery URL/closing date)
  - `building_attributes_and_freshness` (`amenities_json`, `last_deed_date`, `deed_party_name`, `hpd_stale_flag`, optional `dps_submetered`, `dps_doc_url`)
- Decode PLUTO `bldgClass` (`D*` elevator vs. `C*` walk-up) into `building_category` in `scripts/ingest/pluto_geo.mjs`.
- Reusable recipe runner (`scripts/recipes/run-recipe.mjs`) that validates `recipes/<id>/recipe.json`, replays offline fixtures in tests, and runs live public HTTP collection (starting with `nychdc-rerentals`).
- Ingestion script (`scripts/ingest/ingest_enrichment.mjs`) loading verified direct-leasing landlord profiles, amenities, HPD Mitchell-Lama Managers, HPD Marketing Agent PQL, Housing Connect open lotteries, NYCHA BBLs, ACRIS latest deed dates (`bnx9-e6tj` + `8h5j-fqxa`), and optional NY DPS submetering notices.
- Enforce D7/D10 source allowlist: reject LeadIQ, GetProspect, HireRoger, and BlueBook URLs in validation tests.

**Out of scope:**
- Paid lead-broker contact scraping, automated guest-card form submissions, API routes (`R5`).

## Target files

| File | Change |
|---|---|
| `migrations/0002_enrichment_tables.sql` | (new) leasing portals, policies, affordable pathways, amenities, and ACRIS/DPS tables |
| `scripts/ingest/pluto_geo.mjs` | (edit) decode `bldgClass` into `building_category` (elevator vs. walk-up) |
| `scripts/recipes/run-recipe.mjs` | (new) declarative site-recipe runner with offline fixture replay |
| `scripts/ingest/ingest_enrichment.mjs` | (new) direct-leasing, affordable pathway, and ACRIS deed freshness loader |
| `test/recipes/run-recipe.test.mjs` | (new) offline fixture replay and forbidden-source guard tests |

## Steps

- [ ] Add `migrations/0002_enrichment_tables.sql` and update `bldgClass` elevator/walk-up decoding.
- [ ] Implement `scripts/recipes/run-recipe.mjs` and verify offline replay against `recipes/nychdc-rerentals/fixtures/re-rentals-page1.json`.
- [ ] Implement `scripts/ingest/ingest_enrichment.mjs` with forbidden-source validation.
- [ ] Add unit tests and validate against local D1.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Queens hyphenated house number (`137-39 45TH AVENUE`) | Preserved intact for PAD BBL matching (not treated as a range) |
| ACRIS `last_deed_date` newer than HPD `lastRegistrationDate` | Sets `hpd_stale_flag = 1` so UI warns that HPD owner may be outdated |
| Record citing `leadiq.com`, `getprospect.com`, `hireroger.com`, or `thebluebook.com` | Rejected by validator |

## Acceptance criteria

- `run-recipe.mjs --fixture nychdc-rerentals` parses all fixture items cleanly with 0 network calls.
- Forbidden-source guard fails on data-broker/email-guesser URLs.

## Tests

- Unit tests covering NYCHDC fixture replay, Queens address preservation, stale HPD flagging, and forbidden-source rejection (≥8 cases).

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
