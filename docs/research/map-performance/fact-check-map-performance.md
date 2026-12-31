# Fact-check: map performance in Katikati

Date: 2026-12-30 · Scope: Katikati's `main` branch at `7529278`, its pull requests and todo records, read with `git show`, `git grep` and `gh` · Legend: ✅ confirmed · ✏️ corrected · ⚠️ unverified · n/a not a factual claim

"Confirmed" means that the claim matches Katikati's code or its own record. No measurement was repeated.

- **Totals:** 16 rows: 10 ✅ confirmed, 2 ✏️ corrected, 4 ⚠️ unverified, 0 not factual claims.

| # | Claim | Verdict | Source and reason |
|---|---|---|---|
| M1-1 | The first version raised a React counter on each `move` event, and projected, grouped and sorted all pins in render | ✅ | Diff of `workers/app/src/map/EventMap.tsx` in commit `da78b38` (#84), `useRedrawOnMove` and `drawnPins` |
| M1-2 | 300 pins, CPU slowed four times: median frame 33 ms to 17 ms, 95th percentile 167 ms to 17 ms, lag about 10 px to 0 | ✅ | Description of pull request #84, which also says the basemap was blank |
| M1-3 | Pins are moved in the `move` event, out-of-sight ones are skipped, with an 80 px margin | ✅ | `workers/app/src/map/usePinPositions.ts` |
| M1-4 | MapLibre's `move` event comes in the same frame as its drawing | ⚠️ | Stated in that file's comment and consistent with the drag test; MapLibre's documentation was not checked |
| M1-5 | Clusters are grouped in world pixels, at zoom steps of 0.5 rounded down, with `1e-6` for rounding error | ✅ | `workers/app/src/map/clusters.ts`; `useClusterZoom` in `EventMap.tsx` |
| M1-6 | `maxPitch: 0`; a failure note that is cleared on `load` | ✅ | `workers/app/src/map/useMap.ts` |
| M1-7 | The drag test failed on the old code by 8 px and the tilt test without its fix by 106 px | ✅ | Description of pull request #84; the tests are in `workers/app/e2e/map.spec.ts` |
| M1-8 | Marks wake at zoom 14.5, sleep below 14.2, count a frame as 50 ms at most, share one loop and respect reduced motion | ✅ | `workers/app/src/map/useGemMotion.ts` |
| M1-9 | Marks of different kinds are drawn at least 32 px apart | ✏️ | Corrected to "pushed towards 32 px apart": `spread.ts` stops after six rounds, and only place marks are spread |
| M1-10 | A first map view makes about 9 requests, moves about 0.6 MB and costs about $0.007 per thousand views | ✏️ | `docs/todos/ongoing/M1-basemap-on-r2.md`, measured 2026-12-22 in headless Chrome. Its parts add up to 9 or 10 requests, and to $0.006 to $0.0066, so the guide says "under $0.01" |
| M1-11 | The New York extract is 206 MB | ✅ | The same record, "Basemap uploaded" |
| M1-12 | A Worker request costs $0.30 per million and an R2 read $0.36 per million, with free egress | ⚠️ | The same record; Cloudflare's price pages were not read again |
| M1-13 | Wrangler refuses to upload an object over 300 MB | ⚠️ | Comment in `scripts/map/extract.sh`; not tried |
| M1-14 | People could not tell the kinds of place apart by colour | ✅ | The owner's request of 2026-12-30, recorded in pull request #109 |
| M1-15 | A wheel over a pin does not reach the map | ⚠️ | Seen while testing pull request #110; no test pins it down |
| M1-16 | MapLibre sends `load` once for each map, so a tile error after it leaves the note up | ✅ | MapLibre GL JS 6.22.0, `src/ui/map.ts`, guarded by `_loaded`; `useMap.ts` sets the note on every `error` |
