# 0002: Run NYC Rentals on Cloudflare Workers with TanStack Start, D1, and R2

- **Status:** Accepted (owner, 2026-12-31)
- **Date:** 2026-12-31
- **Plan:** [nyc-rentals-app](../plans/nyc-rentals-app.md), D1 and D4

## Context

NYC Rentals (`nyc-rentals.laudebugs.me`) needs an open, low-cost web stack that serves 172,630 indexed apartment buildings (as of December 2026), transit overlays, and shareable building/manager pages without third-party map API keys or separate backend hosting.

## Decision

Run the entire application on Cloudflare using a single Worker:

1. **TanStack Start + React 19 + Vite** via `@cloudflare/vite-plugin` for type-safe URL filter state (`validateSearch`) and edge SSR on public pages (`/b/:bbl`, `/managers/:slug`, `/affordable`). React 19 also provides the pin cleanup required by [hosted-map.md](../guides/hosted-map.md).
2. **Cloudflare D1** (`DB` binding) for indexed apartment buildings, managing agents, listings, transit stops, rent benchmarks, and building records.
3. **Cloudflare R2** (`MAP` binding, added after bucket creation) for self-hosted PMTiles, glyphs, styles, and transit GeoJSON served from `/map/*`.
4. **Custom Worker entrypoint (`src/server.ts`)** so `/api/*` (and later `/map/*`) execute ahead of TanStack Start and unknown API routes return JSON 404s instead of HTML fallbacks.

## Consequences

- Matches the owner's existing Katikati stack (`pnpm`, Biome, Vitest, Wrangler, TanStack Start, MapLibre + PMTiles), reducing cognitive load across repositories.
- Keeps runtime vendor dependencies and map tile fees near zero.
- Requires browser-only lazy loading for MapLibre (`useEffect`) because pages server-render on Workers.
- Remote D1/R2 creation and deploys stay CI-only per `project-policy.json`.
