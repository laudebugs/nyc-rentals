import type { Theme } from "../../lib/theme";

export type TransitOverlayMode = "subway" | "bus" | "rail" | "ferry" | "citibike";

// Layer IDs must stay in sync with `build_transit_layers` in `scripts/map/build-styles.py`.
export const TRANSIT_OVERLAY_LAYERS: Record<TransitOverlayMode, readonly string[]> = {
  subway: ["transit-subway-lines", "transit-subway-stations"],
  bus: ["transit-bus-routes"],
  rail: ["transit-commuter-rail"],
  ferry: ["transit-ferry-routes", "transit-ferry-terminals"],
  citibike: ["transit-citibike-stations"],
};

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

/**
 * Resolves the self-hosted MapLibre style JSON path for the active theme and color scheme.
 */
export function mapStyleUrl(theme: Theme, prefersDark: boolean): string {
  let mode: "light" | "dark";
  if (theme.look === "auto") {
    mode = prefersDark ? "dark" : "light";
  } else {
    mode = theme.look;
  }
  const suffix = theme.hasMoreContrast ? "-contrast" : "";
  return `/map/styles/${mode}${suffix}.json`;
}
