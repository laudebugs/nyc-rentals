# Layout

<!-- FILL IN per project. One line per top-level path: what it is, who owns it, which ADR explains it. Keep the long explanations in each folder's own README. -->

| Path | What it holds |
|---|---|
| `docs/` | Everything written down; see [docs/README.md](../README.md) |
| `src/` | Cloudflare Worker entrypoint (`src/server.ts`), `/map/*` and `/api/*` handlers (`src/worker/`), browser-only map utilities (`src/web/map/`), and TanStack Start React 19 routes (`src/routes/`) |
| `src/web/` | Browser-only MapLibre and PMTiles loader and React 19 map lifecycle hook (`src/web/map/`) |
| `src/shared/` | TypeScript contracts for API requests and responses (`src/shared/types.ts`) |
| `src/components/` | Shared components, one per file, with the letter editor in `editor/` and the data table in `table/` |
| `public/` | The tab icon, home-screen icons and web app manifest, served from `/` |
| `src/styles/` | Color roles, type and the look of each component |
| `src/catalogue/` | Samples of every component, drawn at `/components` for the owner and the tests |
| `src/lib/` | Reading and writing money, days, links and the theme cookie |
| `e2e/` | Playwright checks of the catalogue page |
| `migrations/` | Cloudflare D1 SQL migrations (`0001_initial.sql`, ...) |
| `test/` | Vitest unit and Worker integration tests |
| `recipes/` | Declarative site-recipe bundles (`recipe.json`, `openapi.json`, `fixtures/`) for public rental sources |
| `scripts/` | Repo tooling (todo board, policy/ledger, prose, boundary, worktree-lock), declarative site-recipe runner (`scripts/recipes/`), map tile, glyph, and style pipeline (`scripts/map/`), and offline D1 data ingestion (`scripts/ingest/`) |
| `project-policy.json` | Active Day-0 tolerances and gate limits (validated against `project-policy.schema.json`) |
| `decisions-ledger.jsonl` | Append-only triggerable decision commitments checked by `make check-docs` and `make todos` |
| `.github/` | Workflows, reusable actions, dependabot, PR and issue templates |
| `.agents/skills/` | Skills; `.claude/skills` symlinks here |

## One home per concept

- One home per concept: search before writing a helper or a doc.
- A new top-level folder needs a row here and, if it is a design choice, an ADR.
