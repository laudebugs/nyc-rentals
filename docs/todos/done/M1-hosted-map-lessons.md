# M1: Map lessons from Katikati, and a guide to its map

| Field | Value |
|---|---|
| ID | `M1` |
| Status | `done` |
| Plan | None: the owner asked for it directly on 2026-12-30 |
| Depends on | None |
| ADRs | None |
| Branch | `docs/hosted-map` |
| PR title | `docs(map): lessons on map speed, and a guide to hosting a map` |
| Size | M (about 300 changed lines of prose) |
| PR | Opened from this branch |

## Goal

Record what made Katikati's map smooth, and let another project build the same map. The owner's words: "Let's gather out lessons from improving map usage and add documentation to the scaffold repository as well as how to use the map we used for katikati".

## Scope

**In scope:** a research report with a fact-check log, and a guide.

**Out of scope:** copying Katikati's code into this repo, which would drift from the original. The guide names the files to copy.

## Target files

| File | Change |
|---|---|
| `docs/research/map-performance/README.md` | (new) the report |
| `docs/research/map-performance/fact-check-map-performance.md` | (new) the fact-check log |
| `docs/guides/hosted-map.md` | (new) the guide |
| `docs/research/README.md`, `docs/guides/README.md`, `AGENTS.md` | index rows |

## Acceptance criteria

- Every number in the report is in the fact-check log.
- Every Katikati path the guide names exists on its `main`.

## Verification

```sh
make check
make test
```

## Implementation Record (2026-12-30)

- Written from Katikati's `main` at `7529278`, its pull requests #84, #107, #109 and #110, and its basemap record.
- No measurement was repeated, and the guide was not followed from start to finish on a new project.
- The glyph step has no script to copy, which the guide says.
