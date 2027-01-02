# Layout

<!-- FILL IN per project. One line per top-level path: what it is, who owns it, which ADR explains it. Keep the long explanations in each folder's own README. -->

| Path | What it holds |
|---|---|
| `docs/` | Everything written down; see [docs/README.md](../README.md) |
| `src/` | Cloudflare Worker entrypoint (`src/server.ts`); `/map/*`, `/api/*`, the sitemaps, limits for each visitor (counts in `wrangler.jsonc`), Access verification, and Cron ingestion (`src/worker/`); the app's pages (`src/web/`); and TanStack Start React 19 routes (`src/routes/`) |
| `src/web/` | The app's pages (`pages/`) and their parts (`components/`), what the address bar holds (`explorer/`, `affordable/`, `managers/`, `saved/`), admin status and formatting helpers (`admin/`), the meaning and sign of every term (`terms/`), what the building panel says and whom an inquiry goes to (`building/`), the saved buildings kept in the browser (`state/`), the account, the sync and the names of alerts (`account/`), the browser-only map loader, its hooks, colors and layers (`map/`), what search engines read about each page (`seo/`), and small helpers (`lib/`) |
| `src/shared/` | TypeScript contracts for API requests and responses (`src/shared/types.ts`) |
| `src/components/` | Shared components, one per file, with the letter editor in `editor/`, licensed brand marks in `brand-marks/` and the data table in `table/` |
| `public/` | The tab icon, home-screen icons and web app manifest, served from `/` |
| `src/styles/` | Color roles, type and the look of each component |
| `src/catalogue/` | Samples of every component, drawn at `/components` for the owner and the tests |
| `src/lib/` | Reading and writing money, days, links and the theme cookie |
| `e2e/` | Playwright checks of the catalogue and of the explorer, with made-up buildings |
| `migrations/` | Cloudflare D1 SQL migrations (`0001_initial.sql`, ...) |
| `migrations-accounts/` | Migrations of the accounts database ([0005](../decisions/0005-renter-accounts.md)) |
| `src/worker/accounts/` | Sign-in, saved buildings, alerts, the daily email and everything else that touches the accounts database |
| `test/` | Vitest unit and Worker integration tests |
| `recipes/` | Declarative site-recipe bundles (`recipe.json`, `openapi.json`, `fixtures/`) for public rental sources |
| `scripts/` | Repo tooling (todo board, policy/ledger, prose, boundary, worktree-lock), declarative site-recipe runner (`scripts/recipes/`), map tile extraction (`scripts/map/`), and offline D1 data ingestion (`scripts/ingest/`) |
| `project-policy.json` | Active Day-0 tolerances and gate limits (validated against `project-policy.schema.json`) |
| `decisions-ledger.jsonl` | Append-only triggerable decision commitments checked by `make check-docs` and `make todos` |
| `.github/` | Workflows, reusable actions, dependabot, PR and issue templates |
| `.agents/skills/` | Skills; `.claude/skills` symlinks here |

## One home per concept

- One home per concept: search before writing a helper or a doc.
- A new top-level folder needs a row here and, if it is a design choice, an ADR.
