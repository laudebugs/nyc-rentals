import type { Theme } from "../../lib/theme";

export type TransitOverlayMode = "subway" | "bus" | "rail" | "ferry" | "citibike";

export const TRANSIT_OVERLAY_LAYERS: Record<TransitOverlayMode, readonly string[]> = {
  subway: ["transit-subway-lines", "transit-subway-stations"],
  bus: ["transit-bus-routes"],
  rail: ["transit-commuter-rail"],
  ferry: ["transit-ferry-routes", "transit-ferry-terminals"],
  citibike: ["transit-citibike-stations"],
};

let ready: Promise<typeof import("maplibre-gl")> | undefined;

/**
 * Loads MapLibre GL and registers the `pmtiles://` protocol once in the browser.
 * Safe to call repeatedly across route transitions without re-registering workers.
 */
export function loadMapLibre(): Promise<typeof import("maplibre-gl")> {
  ready ??= Promise.all([
    import("maplibre-gl"),
    import("pmtiles"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
  ]).then(([maplibre, pmtiles, worker]) => {
    maplibre.setWorkerUrl(worker.default);
    maplibre.addProtocol("pmtiles", new pmtiles.Protocol().tile);
    return maplibre;
  });
  return ready;
}

/**
 * Resolves the self-hosted MapLibre style JSON path for the active theme and color scheme.
 */
export function mapStyleUrl(theme: Theme, prefersDark: boolean): string {
  const mode = theme.look === "auto" ? (prefersDark ? "dark" : "light") : theme.look;
  const suffix = theme.hasMoreContrast ? "-contrast" : "";
  return `/map/styles/${mode}${suffix}.json`;
}
