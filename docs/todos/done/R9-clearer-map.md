# R9: Redraw the Map and Place the Person on It

| Field | Value |
|---|---|
| ID | `R9` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md) |
| Depends on | R6, R7a |
| ADRs | None |
| Branch | `feat/clearer-map` |
| PR title | `feat(web): redraw the map and place the person on it` |
| Size | M |
| PR | [#23](https://github.com/laudebugs/nyc-rentals/pull/23) |

## Goal

A renter can tell water, parks, roads, buildings, homes to rent and transit stops apart at a glance, in light and dark. The map keeps moving while they zoom, and shows where they are.

## Context

- The owner found the old map hard to read: its paper colors matched the page, and a home to rent looked much like its neighbors.
- Zooming stopped whenever a pin came under the pointer. The pins lay beside the map's own element, so the map never saw the scroll.
- The bus and commuter rail files, 2.5 MB together, were part of the style even while hidden.

## Scope

**In scope:** the map's colors and layers as code, markers for homes and buildings, signs for stops, the freeze, a "Show my location" button, suggestions in the address box with a tag for each kind, and train lines in the colors of the MTA wherever the app names one.

**Out of scope:** the page of affordable homes, number suggestions, the meaning of terms, and the managers' pages. The official Citi Bike logo waits for the owner's approval of the file.

## Target files

| File | Purpose |
|---|---|
| `src/web/map/{palettes,style,transit,stop-images}.ts` | (new) colors, layers, transit on demand, drawn signs |
| `src/web/components/PinMap.tsx` | pins inside the map's element, location button |
| `src/worker/api/suggest.ts` | (new) `/api/suggest`: tagged suggestions from our own data, then the city's address lookup |
| `src/lib/subway.ts` | (new) line colors for the page and the map |

## Steps

- [x] Measure the freeze and fix it.
- [x] Build the styles in TypeScript and remove the upload scripts.
- [x] Redraw pins and stops.
- [x] Add the location button and the tagged suggestions.
- [x] Show train lines as signs.
- [x] Add tests.

## Edge cases

- The person refuses to share a location, or is outside the city: the map says so and offers an address.
- The city's lookup does not answer: the suggestions from our own data still show.
- An express such as `6X` shares the sign of its line.

## Acceptance criteria

- A scroll that starts on a pin zooms the map.
- Shorelines, park edges and building edges reach 3:1 against the land, and names reach 4.5:1, in all four looks.
- The bus file loads only after somebody turns buses on.

## Implementation Record (2026-12-31)

- **Delivered:** the map's colors, layers and signs as code in `src/web/map/`, pins inside the map's element, `/api/suggest` with tagged suggestions, the location button, and train signs through `src/lib/subway.ts`.
- **Differs from the plan:** the suggestions grew from an address lookup into a search of our own data, at the owner's request.
- **Verified:** 238 Vitest tests, 44 browser tests, and 18 scroll bursts over pins without a slow frame.
- **Left:** the official Citi Bike logo, and a test on a real phone.
