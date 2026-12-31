import type { FilterSpecification, LayerSpecification, Map as MapLibreMap } from "maplibre-gl";
import type { MapPalette } from "./palettes";
import { STOP_IMAGE } from "./stop-images";
import { FIRST_LABEL_LAYER } from "./style";

export const TRANSIT_MODES = ["subway", "bus", "rail", "ferry", "citibike"] as const;
export type TransitOverlayMode = (typeof TRANSIT_MODES)[number];

/** The file behind each group of layers, in `/map/transit/`. */
const SOURCES = {
  "transit-bus-routes": "bus-routes",
  "transit-commuter-rail": "commuter-rail",
  "transit-ferry": "ferry",
  "transit-subway-lines": "subway-lines",
  "transit-subway-stations": "subway-stations",
  "transit-citibike": "citibike",
} as const;

export const STOP_LAYERS = ["transit-subway-stations", "transit-ferry-terminals", "transit-citibike-stations"];

type TransitLayer = Exclude<LayerSpecification, { type: "background" }> & { source: keyof typeof SOURCES };

const isPoint: FilterSpecification = ["==", ["geometry-type"], "Point"];
const isLine: FilterSpecification = ["==", ["geometry-type"], "LineString"];

/** In the order they are drawn, the lowest first: lines, then stops. */
function transitLayers(palette: MapPalette): { mode: TransitOverlayMode; layer: TransitLayer }[] {
  return [
    {
      mode: "bus",
      layer: {
        id: "transit-bus-routes",
        type: "line",
        source: "transit-bus-routes",
        minzoom: 12,
        paint: {
          "line-color": palette.bus,
          "line-opacity": 0.75,
          "line-width": ["match", ["get", "service_class"], "sbs", 2.5, "express", 2, 1.4],
        },
      },
    },
    {
      mode: "rail",
      layer: {
        id: "transit-commuter-rail",
        type: "line",
        source: "transit-commuter-rail",
        paint: {
          "line-color": ["coalesce", ["get", "color"], palette.commuterRail],
          "line-width": 2.4,
          "line-dasharray": [3, 1.5],
        },
      },
    },
    {
      mode: "ferry",
      layer: {
        id: "transit-ferry-routes",
        type: "line",
        source: "transit-ferry",
        filter: isLine,
        paint: { "line-color": palette.ferry, "line-width": 2, "line-dasharray": [2, 2] },
      },
    },
    {
      // A rim in the color of the ground keeps a line apart from the roads and water that it crosses.
      mode: "subway",
      layer: {
        id: "transit-subway-edges",
        type: "line",
        source: "transit-subway-lines",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": palette.land, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3.4, 14, 6.5] },
      },
    },
    {
      mode: "subway",
      layer: {
        id: "transit-subway-lines",
        type: "line",
        source: "transit-subway-lines",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["coalesce", ["get", "color"], palette.label],
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.8, 14, 3.8],
        },
      },
    },
    {
      mode: "citibike",
      layer: {
        id: "transit-citibike-stations",
        type: "symbol",
        source: "transit-citibike",
        minzoom: 14,
        layout: {
          "icon-image": STOP_IMAGE.bike,
          "icon-size": ["interpolate", ["linear"], ["zoom"], 14, 0.65, 16, 1],
          "icon-allow-overlap": true,
        },
      },
    },
    {
      mode: "ferry",
      layer: {
        id: "transit-ferry-terminals",
        type: "symbol",
        source: "transit-ferry",
        filter: isPoint,
        minzoom: 11,
        layout: { "icon-image": STOP_IMAGE.ferry, "icon-allow-overlap": true },
      },
    },
    {
      mode: "subway",
      layer: {
        id: "transit-subway-stations",
        type: "symbol",
        source: "transit-subway-stations",
        minzoom: 12.5,
        layout: {
          "icon-image": ["concat", STOP_IMAGE.subway, ["to-string", ["get", "lines"]]],
          "icon-size": ["interpolate", ["linear"], ["zoom"], 12.5, 0.6, 15, 1],
          "icon-allow-overlap": true,
          "text-field": ["step", ["zoom"], "", 14.5, ["get", "name"]],
          "text-font": ["Inter Tight Variable Bold", "Inter Tight Variable"],
          "text-size": 12,
          "text-anchor": "top",
          "text-offset": [0, 1],
          "text-max-width": 8,
          "text-optional": true,
        },
        paint: { "text-color": palette.label, "text-halo-color": palette.land, "text-halo-width": 1.8 },
      },
    },
  ];
}

export interface ShownTransit {
  visibleOverlays: readonly TransitOverlayMode[];
  /** The kinds of bus to draw while the buses show. Every kind when left out. */
  busClasses: readonly string[] | undefined;
}

/** The layer to draw this one below: the next kind of transit on the map. Lines also stay below every name. */
function layerAbove(map: MapLibreMap, layers: ReturnType<typeof transitLayers>, index: number): string | undefined {
  const isStop = STOP_LAYERS.includes(layers[index]?.layer.id ?? "");
  const next = layers.slice(index + 1).find(({ layer }) => map.getLayer(layer.id))?.layer.id;
  const isNextStop = next !== undefined && STOP_LAYERS.includes(next);
  if (next && isStop === isNextStop) return next;
  return !isStop && map.getLayer(FIRST_LABEL_LAYER) ? FIRST_LABEL_LAYER : undefined;
}

/**
 * Draws the chosen transit and hides the rest. A file loads the first time somebody asks for it: the bus and rail lines
 * alone are 2.5 MB.
 */
export function showTransit(map: MapLibreMap, palette: MapPalette, { visibleOverlays, busClasses }: ShownTransit) {
  const layers = transitLayers(palette);
  for (const [index, { mode, layer }] of layers.entries()) {
    const isShown = visibleOverlays.includes(mode);
    if (map.getLayer(layer.id)) {
      map.setLayoutProperty(layer.id, "visibility", isShown ? "visible" : "none");
      continue;
    }
    if (!isShown) continue;
    if (!map.getSource(layer.source)) {
      const data = `${window.location.origin}/map/transit/${SOURCES[layer.source]}.geojson`;
      map.addSource(layer.source, { type: "geojson", data });
    }
    map.addLayer(layer, layerAbove(map, layers, index));
  }
  if (map.getLayer("transit-bus-routes")) {
    const filter: FilterSpecification | null = busClasses
      ? ["in", ["get", "service_class"], ["literal", [...busClasses]]]
      : null;
    map.setFilter("transit-bus-routes", filter);
  }
}
