# 0003: Scope D1 to 3+ unit NYC apartment buildings and omit PII

- **Status:** Accepted (owner, 2026-12-31)
- **Date:** 2026-12-31
- **Plan:** [nyc-rentals-app](../plans/nyc-rentals-app.md), D2 and D7

## Context

New York City's PLUTO tax-lot file holds 858,545 BBLs (as of December 2026), roughly 595,000 of which are 1–2 family homes exempt from HPD registration. Meanwhile, HPD registration contacts and managing-agent research include individual owners' home mailing addresses, person-named agents, forum-sourced mentions, and mortgage-default servicers.

## Decision

1. **Multi-family apartment scope:** Load all 172,630 NYC buildings with 3+ residential units into `buildings` in Cloudflare D1, indexed by spatial grid buckets (`lat_bucket`, `lon_bucket`), borough, unit count, stabilization, and portfolio tiers.
2. **Listing joins:** Attach condo listings via `COALESCE(billingBbl, bbl)` so condo-lot listings link to their billing building. Keep unmatched (`bbl IS NULL`) listings in `listings` for neighborhood feeds, and flag London-HQ `uhomes` rows (`geo_valid = 0`, `bbl = NULL`).
3. **Strict PII & provenance exclusion:** Never load individual owners' home mailing addresses or person-named agents' mailing addresses into D1. Store zero contacts for person-named agents (including records missing `entityClass`), drop contacts without a `sourceUrl` or from forums, label directory-sourced contacts (`contact_source_type = 'directory'`), and flag `mortgage-default-servicing` entities (`is_mortgage_servicer = 1`) without person names.
4. **Local-only manual D1 loading:** `scripts/ingest/load_d1_local.sh` enforces `--local` and refuses `--remote`; remote D1 loads run only through CI (`project-policy.json`).

## Consequences

- Keeps the D1 database compact (~120 MB indexed) and fast for viewport bounding-box queries.
- Prevents personal home addresses, unverified forum numbers, and foreclosure servicers from appearing as leasing contacts in any public API response.
