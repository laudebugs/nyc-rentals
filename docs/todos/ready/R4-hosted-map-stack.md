# R4: Set up self-hosted R2, PMTiles, and MapLibre map stack with transit overlays

| Field | Value |
|---|---|
| ID | `R4` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D4 |
| Depends on | R1, R3 |
| ADRs | None |
| Branch | `feat/r4-hosted-map-stack` |
| PR title | `feat(map): serve pmtiles, glyphs, styles, and transit overlays from r2` |
| Size | M |
| PR | — |

## Goal

Implement the self-hosted NYC map pipeline on Cloudflare Workers + R2 + PMTiles + MapLibre following `docs/guides/hosted-map.md`, including MTA subway line, station, and NYC Ferry layers styled in light and dark modes.

## Context

- [hosted-map.md](../../guides/hosted-map.md): full reference for `extract.sh`, `/map/*` Worker range route, `fontnik` glyphs, style builder, and zero-rerender pin positioning.
- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D4 specifies `nyc-rentals-map` bucket and transit overlays.

## Scope

**In scope:**
- Worker route `src/worker/map/files.ts` serving `/map/*` from `env.MAP` with `206` byte ranges, `416` out-of-range responses, and path-traversal protection (`..`/`.`).
- Map style generator (`scripts/map/build-styles.py`) and upload script (`scripts/map/upload-styles.mjs`) referencing `nyc.pmtiles` and `transit/*.geojson` with OpenStreetMap, MTA, and NYC Ferry attribution.
- Tile extraction script (`scripts/map/extract.sh`) for NYC bounding box (`-74.30,40.48,-73.68,40.93`).
- Browser-only MapLibre + PMTiles loader (`src/web/map/maplibre.ts`) and hook (`src/web/map/useMap.ts`) with load-error handling.
- Cloudflare Vitest tests for `/map/*` range and security behavior.

**Out of scope:**
- Building pins, clustering, and filter bar (`R6`), building detail drawer (`R7`).

## Target files

| File | Change |
|---|---|
| `src/worker/map/files.ts` | (new) R2 byte-range map asset server |
| `src/web/map/maplibre.ts` | (new) lazy MapLibre + PMTiles protocol loader |
| `src/web/map/useMap.ts` | (new) React 19 map lifecycle hook |
| `scripts/map/extract.sh` | (new) Protomaps NYC tile extractor |
| `scripts/map/build-styles.py` | (new) light/dark MapLibre styles with transit layers |
| `scripts/map/upload-styles.mjs` | (new) R2 style uploader with `--dry-run` |
| `test/worker/map-files.test.ts` | (new) range, 416, and path-traversal tests |

## Steps

- [ ] Implement `src/worker/map/files.ts` and mount it before the SPA router in `src/worker/index.ts`.
- [ ] Write `scripts/map/extract.sh`, `build-styles.py`, and `upload-styles.mjs`.
- [ ] Implement `src/web/map/maplibre.ts` and `useMap.ts` with pre-load error fallback.
- [ ] Ask owner for approval before cutting the ~206 MB tile file, creating the `nyc-rentals-map` R2 bucket, and uploading assets (`docs/guides/hosted-map.md`).

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `GET /map/nyc.pmtiles` with `Range: bytes=0-1023` | `206 Partial Content` with exact 1,024 bytes and `Content-Range` |
| `Range` past EOF | `416 Range Not Satisfiable` with total file size |
| `GET /map/../secret` or `/map/a/./b` | `400` or `403` refusal |
| Tile load error before map `load` | Shows fallback notice; clears on `load` |

## Acceptance criteria

- Worker range tests pass in Vitest.
- Local `--local` R2 bucket serves streets and MTA subway lines in MapLibre at zooms 10, 13, and 16.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
