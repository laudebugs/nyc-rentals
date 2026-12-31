# Site-atlas research pairs live capture with an independent reviewer

When an agentic app integrates third-party websites, ad-hoc scraping drifts quickly. Document each target platform in a repeatable site atlas so adapters, normalizers, and tests stay grounded in captured evidence.

## Keep one self-contained folder per target site

Store each researched platform under `sites/<slug>/` with eight required files:

| File | Purpose |
|---|---|
| `README.md` | One-page summary: stack, auth model, bot perimeter, and capture date |
| `01-architecture.md` | Frontend framework, CDN, SSR/hydration state, and anti-bot boundaries |
| `02-api-endpoints.md` | Verified endpoints, methods, required headers, and live status codes |
| `03-ui-kit.md` | Visual tokens, typography, layout rhythm, and key component patterns |
| `04-app-blueprint.md` | Adapter mapping, human handoff boundaries, and safe read/write split |
| `openapi.json` | Strict OpenAPI 3.0.x schema matching only observed fields and status codes |
| `tokens.json` | Machine-readable brand colors, spacing, and typography extracted from live CSS |
| `fact-check.md` | Evidence log mapping each major claim to an archived local capture |

Archive raw HTML, JSON responses, and screenshots locally under `captures/<slug>/`. Keep `captures/` gitignored so raw sessions, PII, and large responses never enter version control.

## Separate the researcher from the reviewer

Run site research in two independent passes:

1. **Researcher pass.** Inspect the live site in a signed-in or clean real Chromium session, archive raw responses under `captures/<slug>/`, and draft all eight files under `sites/<slug>/`.
2. **Independent reviewer pass.** Launch a fresh agent that reads only the archived captures and the eight docs. It flags invented JSON fields, unarchived headers, leaked cookie tokens, or missing nullable fields as blockers before anything merges.

## Enforce the contract automatically

Run `node scripts/check-sites.mjs` in `make check-docs`. The script verifies all eight files exist, validates `openapi.json` and `tokens.json` as strict JSON, and fails on leaked session cookies or bearer tokens.
