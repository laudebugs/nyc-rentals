# A web map stays smooth when its pins move without a UI render

- **Status:** Done · **Date:** 2026-12-30 · **Evidence as of:** December 2026
- **Method:** read Katikati's code, pull requests and todo records from its own map work. Nothing was measured again for this report. Each number is in [fact-check-map-performance.md](fact-check-map-performance.md).
- **Project:** Katikati, an app for finding events in New York. It uses React 19, MapLibre GL JS 6.22 and a basemap served from its own Cloudflare R2 bucket.

Katikati's map lagged when it was dragged, and its pins trailed behind the streets. The basemap was not the cause: React was redrawing every pin on every frame. Moving the pins directly, inside the map's own event, halved the median frame time and removed the lag. To build a map this way, follow [the hosted map guide](../../guides/hosted-map.md).

## Redrawing every pin on every frame caused the lag

The pins are HTML buttons laid over the map's canvas, so that they can take focus and have names for screen readers. The first version kept a counter in React state and raised it on each map `move` event. Every frame of a drag therefore projected all the pins, grouped them into clusters again, sorted them and rendered them.

React also drew after the map did, so the pins showed the position of an earlier frame. That gap was about 10 px during a drag.

## Moving pins in the map's own event fixed it

The fix has four parts, and each removes work from the frame:

- **Write positions directly.** MapLibre's `move` event comes in the same frame as its drawing. A listener projects each point there and sets the element's `translate` style. React renders only when the set of pins changes.
- **Skip pins that stay out of sight.** A pin that was outside the view, and still is, keeps its old position. An 80 px margin covers pins that show only in part.
- **Group in world pixels, not screen pixels.** Positions on the whole world's map do not change when a person pans, so panning never regroups.
- **Group again only at half steps of zoom.** The zoom is rounded down, so pins between two steps are further apart than when they were grouped, never closer.

| 300 pins, CPU slowed four times | Before | After |
|---|---|---|
| Median panning frame | 33 ms | 17 ms |
| 95th percentile frame | 167 ms | 17 ms |
| Distance pins trail the map | about 10 px | 0 px |

The basemap was blank in this test, so the numbers show the cost of the pins alone.

## Four details broke the first attempts

- **A tilted map breaks grouping.** Distances are worked out on a flat map, so tilting drew far pins over each other. Setting `maxPitch: 0` keeps the map flat.
- **Position and decoration need separate CSS properties.** The script owns `translate`. The stylesheet keeps `transform` for the anchor and the tap effect, so neither overwrites the other.
- **A zoom can stop a hair short of its target.** A rounding error left the zoom below its step, so clusters did not part. Adding `1e-6` before rounding down fixed it.
- **One failed tile is not a broken map.** MapLibre reports each failed tile or glyph as an error. The app clears its failure note on `load`, but MapLibre sends `load` only once for each map. A tile that fails after that still leaves the note up, which Katikati has yet to fix.

## Decoration must cost nothing while it is still

Later work made some marks swing on springs as the map moves. The same rule applied: write styles directly and stay out of React. Four limits keep it cheap:

- One animation frame loop runs all the springs, and it stops when every mark is at rest.
- The marks wake only at zoom 14.5 or closer, where few are in view. They sleep below 14.2, and the gap between the two stops flicker.
- A frame counts as 50 ms at most, so a tab that was hidden does not throw the marks when it returns.
- People who ask their device for less motion get still marks.

The frame cost of these springs was not measured.

## Marks need different shapes as well as different colours

People could not tell three kinds of place apart when only the colour of a diamond changed. Each kind now has its own shape, colour and picture, and its own clusters, so a count never hides what it counts. Place marks that would overlap are pushed towards 32 px apart. A dense crowd can stay closer, and event pins are not moved.

## Test drawn positions in a real browser

Unit tests cannot see a pin trail the map. Three browser tests caught what they missed:

- **Drag test.** It records, in every frame, the gap between two marks that stand for fixed points. The gap must stay under 1 px. The old code failed by 8 px.
- **Tilt test.** It drags with the right button and checks the same gap. Without `maxPitch: 0` it failed by 106 px.
- **Cluster test.** It taps a cluster and expects separate pins.

Start a test drag or a wheel zoom where no pin stands. A wheel over a pin does not reach the map.

## What was not verified

- No frame times were recorded on a real phone, or with real map tiles drawing under the pins.
- The measurement came before places and their springs were added, and was not repeated.
- Several hundred HTML pins are the most that was tried. For thousands, compare MapLibre's own symbol layers first. That advice is an opinion, not a result.
