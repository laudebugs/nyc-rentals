# R4: Set up self-hosted R2, PMTiles, and MapLibre map stack with transit overlays

| Field | Value |
|---|---|
| ID | `R4` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D4 |
| Depends on | R1, R3 |
| ADRs | None |
| Branch | `feat/r4-hosted-map-stack` |
| PR title | `feat(map): serve pmtiles, glyphs, styles, and transit overlays from r2` |
| Size | M |
| PR | #13 |

## Goal

Implement the self-hosted NYC map pipeline on Cloudflare Workers + R2 + PMTiles + MapLibre following `docs/guides/hosted-map.md`, including toggleable subway, bus, commuter rail, ferry, and Citi Bike layers in light and dark modes.

## Context

- [hosted-map.md](../../guides/hosted-map.md): full reference for `extract.sh`, creating the R2 bucket before deploying the `MAP` binding, committing a `fontnik` glyph script, `/map/*` range route, and style builder.
- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D4 specifies `nyc-rentals-map` bucket and multi-mode transit overlays.

## Scope

**In scope:**
- Add `MAP` R2 binding (`nyc-rentals-map`) to `wrangler.jsonc` only after owner confirms bucket creation (`docs/guides/hosted-map.md` §2).
- Worker route `src/worker/map/files.ts` serving `/map/*` from `env.MAP` with `206` byte ranges, `416` out-of-range responses, and path-traversal protection (`..`/`.`).
- Glyph generation script (`scripts/map/build-glyphs.mjs` using `fontnik`) committed to the repo (`docs/guides/hosted-map.md` §4).
- Map style generator (`scripts/map/build-styles.py`) and upload script (`scripts/map/upload-styles.mjs`) referencing `nyc.pmtiles` and `transit/*.geojson` with OpenStreetMap, MTA, NYC Ferry, and Citi Bike attribution.
- Tile extraction script (`scripts/map/extract.sh`) for NYC bounding box (`-74.30,40.48,-73.68,40.93`).
- Browser-only MapLibre + PMTiles loader (`src/web/map/maplibre.ts`) and hook (`src/web/map/useMap.ts`) with load-error handling.
- Cloudflare Vitest tests for `/map/*` range and security behavior.

**Out of scope:**
- Building pins, clustering, and filter bar (`R6`), building detail drawer (`R7a`).

## Target files

| File | Change |
|---|---|
| `wrangler.jsonc` | (edit) add `MAP` R2 bucket binding after bucket exists |
| `src/worker/map/files.ts` | (new) R2 byte-range map asset server |
| `src/web/map/maplibre.ts` | (new) lazy MapLibre + PMTiles protocol loader |
| `src/web/map/useMap.ts` | (new) React 19 map lifecycle hook |
| `scripts/map/extract.sh` | (new) Protomaps NYC tile extractor |
| `scripts/map/build-glyphs.mjs` | (new) `fontnik` glyph PBF generator |
| `scripts/map/build-styles.py` | (new) light/dark MapLibre styles with all transit layers |
| `scripts/map/upload-styles.mjs` | (new) R2 style uploader with `--dry-run` |
| `test/worker/map-files.test.ts` | (new) range, 416, and path-traversal tests |

## Steps

- [x] Implement `src/worker/map/files.ts` and mount it before the SPA router in `src/server.ts`.
- [x] Write `scripts/map/extract.sh`, `build-glyphs.mjs`, `build-styles.py`, and `upload-styles.mjs`.
- [x] Implement `src/web/map/maplibre.ts` and `useMap.ts` with pre-load error fallback.
- [x] Ask owner for approval before cutting the ~206 MB tile file, creating the `nyc-rentals-map` R2 bucket, uploading assets, and adding the `MAP` binding to `wrangler.jsonc`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `GET /map/nyc.pmtiles` with `Range: bytes=0-1023` | `206 Partial Content` with exact 1,024 bytes and `Content-Range` |
| `Range` past EOF | `416 Range Not Satisfiable` with total file size |
| `GET /map/../secret` or `/map/a/./b` | `400` or `403` refusal |
| Tile load error before map `load` | Shows fallback notice; clears on `load` |

## Acceptance criteria

- Worker range tests pass in Vitest.
- Local `--local` R2 bucket serves streets and transit layers in MapLibre at zooms 10, 13, and 16.

## Tests

- Vitest suite for `/map/*` covering 200, 206, 416, 404, HEAD, and path-traversal rejection.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/agents/commands.md` (local map seed instructions).

## Risks and open questions

- Confirming font choice and licence before generating `fontnik` glyph PBF ranges.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **PR:** #13 (`feat/r4-hosted-map-stack`)
- **Delivered:** `src/worker/map/files.ts` (mounted ahead of `/api/*` and TanStack Start in `src/server.ts`, supporting `200`, `206` byte ranges, `416` out-of-range, `404`, `405`, `503` when `MAP` is unbound, and raw-pathname traversal protection), `src/web/map/maplibre.ts` and `src/web/map/useMap.ts` (lazy MapLibre + PMTiles protocol loader, theme-synced style URLs, transit overlay toggles, and pre-load error fallback), `scripts/map/{extract.sh,build-glyphs.mjs,build-styles.py,upload-styles.mjs}`, `docs/agents/{commands,layout}.md`, and 20 tests in `test/worker/map-files.test.ts` (using an in-memory `R2Bucket` fake until `MAP` is bound in `wrangler.jsonc`).
- **Deferred pending owner approval (stop-and-ask):** Cutting the ~206 MB `nyc.pmtiles` extract, creating the remote `nyc-rentals-map` R2 bucket, uploading remote assets, and adding the `MAP` R2 binding to `wrangler.jsonc`.
- **Verification:** `build-styles.py` + `upload-styles.mjs --dry-run` verified; `make check` and 146/146 Vitest tests passing.
