# Add a map that you host and style yourself

For anyone adding a map to an app on Cloudflare Workers. It sets up the map that Katikati, an events app for New York, uses: OpenStreetMap streets in the app's own colours, with no outside map service at run time. The lessons behind the pin code are in [the map performance report](../research/map-performance/README.md).

You need a Worker, the `pmtiles` command-line tool and Wrangler. The code below assumes Vite and React 19 or later: older versions of React do not run the clean-up that removes a pin. The Katikati paths are in the private repository `laudebugs/katikati`; copy the files from there.

## Four kinds of file in one bucket make the map

| In the bucket | What it is | Made by |
|---|---|---|
| `<area>.pmtiles` | The streets, water and parks of your area, in one file | `scripts/map/extract.sh` |
| `fonts/<font>/<range>.pbf` | The letters for street and place names | `fontnik`, from your font files |
| `styles/<theme>-<mode>.json` | The colours, one file for each theme and mode | `docs/design/map-style/build_styles.py` |
| `transit/lines.geojson` | Optional: lines of your own, such as a subway | Your own import |

The browser loads MapLibre, which reads a style, and the style names the other three. MapLibre reads the tile file in small pieces, by byte range, so nobody downloads all of it.

Use a bucket for each project. Katikati's styles point at Katikati's own address, and its files are served only to people who are signed in.

## Ask the owner before the steps that need a yes

Three steps download third-party data or change a shared account. State the size and the cost, then follow [stop and ask](../guidelines/stop-and-ask.md) for each one:

- cutting the tiles, which downloaded 216 MB for New York;
- creating the bucket;
- uploading the files.

Katikati measured 9 or 10 requests and 0.6 MB for a first map view, which comes to under $0.01 for a thousand views (December 2026). Check Cloudflare's current prices before you quote a cost.

## 1. Cut the tiles for your area

Copy `scripts/map/extract.sh`, and replace its default bucket, `katikati-map`, with yours. Give it the date of a [Protomaps build](https://docs.protomaps.com/basemaps/downloads) and your area as west, south, east, north:

```sh
BBOX=-74.40,40.45,-73.40,41.40 OUT=my-area.pmtiles scripts/map/extract.sh 20261221
```

New York with its inner suburbs came to 206 MB. Wrangler is recorded as refusing files over 300 MB, so use the S3 API or `rclone` for a larger area.

## 2. Create the bucket and bind it

```sh
pnpm exec wrangler r2 bucket create my-map
```

```jsonc
// wrangler.jsonc
"r2_buckets": [{ "binding": "MAP", "bucket_name": "my-map" }]
```

Create the bucket before you deploy the binding, because a deploy fails while a bound bucket is missing. Then upload the tiles:

```sh
pnpm exec wrangler r2 object put my-map/my-area.pmtiles --file my-area.pmtiles \
  --content-type application/octet-stream --remote
```

## 3. Serve the files from your own address

Copy `workers/app/src/map/files.ts`. The route answers `/map/<name>` and must do three things:

- answer a `Range` request with `206` and only those bytes;
- answer a range past the end of the file with `416` and the file's size;
- refuse a name in which a whole part between slashes is `.` or `..`, such as `../secret`. Dots inside a file name are fine.

Call it from the Worker before the app's own router:

```ts
const { pathname } = new URL(request.url);
if (["GET", "HEAD"].includes(request.method) && pathname.startsWith(MAP_PREFIX)) {
  return serveMapFile(request, env.MAP);
}
```

If your app needs a sign-in, check it here too, as `workers/app/src/worker/own-routes.ts` does. Keep `/map/*` out of any service worker rule that answers with the app's page.

The tests in `workers/app/test/map-files.test.ts` need the Cloudflare Vitest plugin and a test bucket bound as `MAP`. Remove the `own-routes` import and the tests that use it, because they cover Katikati's sign-in.

## 4. Make the letters and the styles

**With MapLibre 6 you can skip the glyph files.** Leave `glyphs` out of the style, and MapLibre draws the labels with a font that the page has loaded. Name the font family in `text-font`. For bold labels, put a made-up name that ends in `Bold` first, such as `["Inter Tight Variable Bold", "Inter Tight Variable"]`: MapLibre reads the weight from the first name and takes the letters from the second. NYC Rentals does this. The next paragraph is for older versions.

**You can also skip the style files.** NYC Rentals builds its styles in the browser from `src/web/map/style.ts`, and passes the object to MapLibre in place of an address. A new color then goes live with the app, with nothing to upload.

Make the glyph files with [`fontnik`](https://github.com/mapbox/node-fontnik) from a font whose licence allows it, and upload all 256 ranges for each weight. Katikati kept no script for this step, so write one and commit it. The folder name must match the font name in the style, such as `Figtree Regular`.

Copy `docs/design/map-style/build_styles.py`. It needs these colours for each theme and mode, as six-digit hex values such as `#F2EFF6`:

| Colour | Draws |
|---|---|
| `map` | Land, and the outline round labels |
| `mapWater` | Water |
| `mapStreet` | Streets and paths |
| `ink`, `ink2` | Buildings, and the labels |

Change these parts of the script, which are Katikati's own:

- **Palettes:** `read_palettes` reads one of Katikati's design files. Replace it with your own dictionary of `(theme, mode)` to colours.
- **File name:** put your tile file in place of `nyc-nj.pmtiles`.
- **Fonts:** set `LABEL_FONT` and `LABEL_FONT_BOLD` to your glyph folders.
- **Credits:** remove "Transit data: MTA, NYC Ferry" from `ATTRIBUTION` unless you draw that data.
- **Style name:** replace "Katikati" in `build_style`.
- **Lines:** remove the `transit` source and its layers if you have no lines of your own.

Then write the style files:

```sh
python3 docs/design/map-style/build_styles.py
```

Copy `scripts/map/upload-styles.mjs`, which fills in your address and uploads every style. Set its `appDir` to the folder that holds your `wrangler.jsonc`, and replace its default address and bucket. A dry run does not check that folder:

```sh
MAP_ORIGIN=https://app.example.com/map MAP_BUCKET=my-map node scripts/map/upload-styles.mjs --dry-run
```

Run the same command without `--dry-run` to upload. **Upload a new theme's styles before you deploy the theme**, or its map has no streets.

## 5. Load the map only in the browser

Install `maplibre-gl` and `pmtiles`. Both have a BSD 3-Clause licence. Katikati uses versions 6.22.0 and 4.5.0.

```ts
let ready: Promise<typeof import("maplibre-gl")> | undefined;

/** MapLibre, set up once however often a map opens. */
export function loadMapLibre() {
  ready ??= Promise.all([
    import("maplibre-gl"),
    import("pmtiles"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"), // "?url" is Vite's way to get a file's address
  ]).then(([maplibre, pmtiles, worker]) => {
    maplibre.setWorkerUrl(worker.default);
    maplibre.addProtocol("pmtiles", new pmtiles.Protocol().tile);
    return maplibre;
  });
  return ready;
}
```

Create the map in an effect, and remove it when the screen goes away. `workers/app/src/map/useMap.ts` is the whole hook. It expects the loader above in `maplibre.ts`, with a `styleUrl` function that returns the style's address, and it reads the person's theme with `readLook`. Replace both with your own:

```ts
const map = new maplibre.Map({
  container,
  style: "/map/styles/espresso-light.json",
  center: [-73.93, 40.68], // longitude first
  zoom: 14,
  maxPitch: 0, // pins are grouped on a flat map
  attributionControl: { compact: true },
});
```

Import `maplibre-gl/dist/maplibre-gl.css` beside the component. Give the container a width and a height, because MapLibre sets its `position` itself.

Keep the credits on the map. OpenStreetMap's licence asks for its name with a link, and the styles carry it. Add a line for any other data you draw.

## 6. Put pins on the map without a render per frame

Copy `usePinPositions.ts` and `distance.ts` from `workers/app/src/map/`. Each place needs a `latitude` and a `longitude`:

```tsx
const keepAt = usePinPositions(map);

<div className="map-frame">
  <div ref={container} className="map-canvas" />
  <section className="map-pins" aria-label="Places on the map">
    {map && places.map((place) => (
      <button key={place.id} ref={keepAt(place)} className="map-pin" type="button">{place.name}</button>
    ))}
  </section>
</div>
```

```css
.map-frame { position: relative; isolation: isolate; height: 360px; overflow: hidden; }
.map-canvas { width: 100%; height: 100%; }
.map-pins { position: absolute; inset: 0; pointer-events: none; } /* lets a drag through to the map */
.map-pin {
  position: absolute; left: 0; top: 0; pointer-events: auto;
  transform: translate(-50%, -100%); /* the tip on the point; the script owns `translate` */
}
```

Never set React state from the `move` event. Two more files deal with close pins, and `workers/app/src/map/EventMap.tsx` shows how to use both:

- **Clusters:** `clusters.ts` groups the pins. `useClusterZoom` and `drawnPins` in `EventMap.tsx` work the groups out again only when the zoom crosses a half step.
- **Overlapping kinds:** `spread.ts`, which needs `clusters.ts`, returns how far to draw each mark from its point. Your pin must apply that offset.

## 7. Say so when the map cannot load

MapLibre sends `error` for every tile that fails, and `load` once for each map. Show a short note when an `error` comes before `load`, and clear it on `load`. Ignore later tile errors, because no second `load` comes to clear a note. Katikati's own hook misses that last point. Keep the same content in a list on the page. The list serves people whose map failed and people who use a screen reader.

## 8. Test it with and without the real files

- **Local run:** the local bucket starts empty, so pins show on a plain background. To see streets, put the tiles, glyphs and styles in the local bucket with `--local` and `MAP_ORIGIN=http://localhost:5173/map`. If your dev server keeps its state in another folder, pass that folder to every Wrangler command with `--persist-to`, also inside the upload script.
- **Browser tests:** no tiles are needed. Adapt the drag, tilt and cluster tests in `workers/app/e2e/map.spec.ts`. They need two marks at fixed points and two pins close together.
- **Real streets:** open each theme at zoom 10, 13 and 16 on the deployed app and look at it. Then drag the map on a real phone.

## Roll back by hiding the map, then removing the files

Take the map off the screen first; the list keeps working. Remove the binding and deploy that. Delete the bucket last, after the owner agrees, because a deploy with the binding fails once the bucket is gone.
