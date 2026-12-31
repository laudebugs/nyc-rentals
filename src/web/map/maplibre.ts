import type { Theme } from "../../lib/theme";
import type { MapLook } from "./palettes";

let mapLibrePromise: Promise<typeof import("maplibre-gl")> | undefined;

/**
 * Loads MapLibre GL and registers the `pmtiles://` protocol once in the browser.
 * Resets the cached promise on failure so a transient chunk error can retry.
 */
export function loadMapLibre(): Promise<typeof import("maplibre-gl")> {
  mapLibrePromise ??= Promise.all([
    import("maplibre-gl"),
    import("pmtiles"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
  ])
    .then(([maplibre, pmtiles, worker]) => {
      maplibre.setWorkerUrl(worker.default);
      maplibre.addProtocol("pmtiles", new pmtiles.Protocol().tile);
      return maplibre;
    })
    .catch((err) => {
      mapLibrePromise = undefined;
      throw err;
    });
  return mapLibrePromise;
}

/** Which colors the map wears for the reader's theme. */
export function mapLookFor(theme: Theme, prefersDark: boolean): MapLook {
  let mode: "light" | "dark";
  if (theme.look === "auto") {
    mode = prefersDark ? "dark" : "light";
  } else {
    mode = theme.look;
  }
  return theme.hasMoreContrast ? `${mode}-contrast` : mode;
}
