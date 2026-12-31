import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { MAP_PALETTES, type MapLook, type MapPalette } from "./palettes";

// Without a `glyphs` address, MapLibre draws the labels with the page's own web font.
const FONT = ["Inter Tight Variable"];
// MapLibre reads the weight from the first name. That name is no real font, so the letters come from the second.
const FONT_BOLD = ["Inter Tight Variable Bold", "Inter Tight Variable"];

const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Transit: MTA, NYC Ferry, Citi Bike';

export const PARK_PATTERN = "park-dots";
/** The first layer of labels. Transit is drawn below it. */
export const FIRST_LABEL_LAYER = "water-labels";

const GREEN_KINDS = [
  ...["park", "garden", "golf_course", "grass", "grassland", "forest", "wood", "meadow", "scrub", "nature_reserve"],
  ...["cemetery", "recreation_ground", "playground", "pitch", "zoo", "allotments", "wetland"],
];
/** Large places that people know by name. A lawn between two blocks gets the color but no dots and no edge. */
const NAMED_GREEN_KINDS = ["park", "cemetery", "golf_course", "nature_reserve", "zoo", "forest"];
const SAND_KINDS = ["beach", "sand"];
const WORKS_KINDS = ["aerodrome", "runway", "railway", "industrial"];

const kindIn = (kinds: readonly string[]): FilterSpecification => ["in", ["get", "kind"], ["literal", [...kinds]]];
const isArea: FilterSpecification = ["==", ["geometry-type"], "Polygon"];

/** Widths in pixels by zoom, such as `[10, 0.5, 14, 2]`. */
const byZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.4], ["zoom"], ...stops] as unknown as ExpressionSpecification;

const fromTiles = <Id extends string>(id: Id, sourceLayer: string) => ({
  id,
  source: "protomaps",
  "source-layer": sourceLayer,
});

function groundLayers(palette: MapPalette): LayerSpecification[] {
  const greens = fromTiles("parks", "landuse");
  return [
    { id: "background", type: "background", paint: { "background-color": palette.land } },
    {
      ...fromTiles("works", "landuse"),
      type: "fill",
      filter: kindIn(WORKS_KINDS),
      paint: { "fill-color": palette.works },
    },
    {
      ...fromTiles("sand", "landuse"),
      type: "fill",
      filter: kindIn(SAND_KINDS),
      paint: { "fill-color": palette.sand },
    },
    { ...greens, type: "fill", filter: kindIn(GREEN_KINDS), paint: { "fill-color": palette.park } },
    {
      ...greens,
      id: "park-dots",
      type: "fill",
      minzoom: 12,
      filter: kindIn(NAMED_GREEN_KINDS),
      paint: { "fill-pattern": PARK_PATTERN },
    },
    {
      ...greens,
      id: "park-edges",
      type: "line",
      minzoom: 11,
      filter: kindIn(NAMED_GREEN_KINDS),
      paint: { "line-color": palette.parkLine, "line-width": byZoom(11, 0.5, 16, 1.6) },
    },
    { ...fromTiles("water", "water"), type: "fill", filter: isArea, paint: { "fill-color": palette.water } },
    {
      ...fromTiles("water-edges", "water"),
      type: "line",
      filter: isArea,
      paint: { "line-color": palette.waterLine, "line-width": byZoom(9, 0.6, 16, 2) },
    },
    {
      ...fromTiles("buildings", "buildings"),
      type: "fill",
      minzoom: 13,
      filter: isArea,
      paint: { "fill-color": palette.building, "fill-outline-color": palette.buildingLine },
    },
  ];
}

interface RoadLook {
  id: string;
  kind: string;
  color: string;
  edge: string;
  width: number[];
  minzoom?: number;
}

/** Each kind of road is a line over a wider, darker one, so a road has edges on any ground. */
function roadLayers(palette: MapPalette): LayerSpecification[] {
  const { road, roadLine, highway, highwayLine } = palette;
  const roads: RoadLook[] = [
    { id: "minor", kind: "minor_road", color: road, edge: roadLine, width: [12, 0.6, 14, 2.4, 17, 12], minzoom: 12 },
    { id: "major", kind: "major_road", color: road, edge: roadLine, width: [10, 0.8, 14, 4.5, 17, 18] },
    { id: "highway", kind: "highway", color: highway, edge: highwayLine, width: [9, 1.2, 14, 5, 17, 18] },
  ];
  const drawLine = ({ kind, minzoom = 0 }: RoadLook, id: string) => ({
    ...fromTiles(id, "roads"),
    type: "line" as const,
    minzoom,
    filter: kindIn([kind]),
    layout: { "line-cap": "round" as const, "line-join": "round" as const },
  });
  const edges = roads.map((look): LayerSpecification => {
    const widthWithEdge = look.width.map((value, index) => (index % 2 === 0 ? value : value + 1.6));
    return {
      ...drawLine(look, `road-${look.id}-edges`),
      paint: { "line-color": look.edge, "line-width": byZoom(...widthWithEdge) },
    };
  });
  const surfaces = roads.map(
    (look): LayerSpecification => ({
      ...drawLine(look, `road-${look.id}`),
      paint: { "line-color": look.color, "line-width": byZoom(...look.width) },
    }),
  );
  const tracks: LayerSpecification = {
    ...fromTiles("rail-tracks", "roads"),
    type: "line",
    minzoom: 13,
    filter: kindIn(["rail"]),
    paint: { "line-color": palette.rail, "line-width": 1.2, "line-dasharray": [4, 2] },
  };
  return [tracks, ...edges, ...surfaces];
}

function labelLayers(palette: MapPalette): LayerSpecification[] {
  const halo = (color: string, ground: string) => ({
    "text-color": color,
    "text-halo-color": ground,
    "text-halo-width": 1.6,
  });
  return [
    {
      ...fromTiles(FIRST_LABEL_LAYER, "water"),
      type: "symbol",
      filter: ["has", "name"],
      layout: {
        "text-field": ["get", "name"],
        "text-font": FONT_BOLD,
        "text-size": 12,
        "text-letter-spacing": 0.08,
        "text-max-width": 7,
      },
      paint: halo(palette.waterLabel, palette.water),
    },
    {
      ...fromTiles("park-labels", "pois"),
      type: "symbol",
      minzoom: 13,
      filter: kindIn(NAMED_GREEN_KINDS),
      layout: { "text-field": ["get", "name"], "text-font": FONT_BOLD, "text-size": 12, "text-max-width": 7 },
      paint: halo(palette.parkLabel, palette.park),
    },
    {
      ...fromTiles("road-labels", "roads"),
      type: "symbol",
      minzoom: 13.5,
      filter: kindIn(["minor_road", "major_road", "highway"]),
      layout: {
        "symbol-placement": "line",
        "text-field": ["get", "name"],
        "text-font": FONT,
        "text-size": byZoom(13, 10.5, 17, 14),
      },
      paint: halo(palette.roadLabel, palette.road),
    },
    {
      ...fromTiles("place-labels", "places"),
      type: "symbol",
      layout: {
        "text-field": ["get", "name"],
        "text-font": FONT_BOLD,
        "text-size": ["interpolate", ["linear"], ["zoom"], 10, 12, 15, 16],
        "text-max-width": 8,
      },
      paint: halo(palette.label, palette.land),
    },
  ];
}

/** The streets, water, parks and names. Transit joins it once somebody asks to see it. `origin` serves `/map/*`. */
export function buildMapStyle(look: MapLook, origin: string): StyleSpecification {
  const palette = MAP_PALETTES[look];
  return {
    version: 8,
    name: `NYC Rentals (${look})`,
    sources: { protomaps: { type: "vector", url: `pmtiles://${origin}/map/nyc.pmtiles`, attribution: ATTRIBUTION } },
    layers: [...groundLayers(palette), ...roadLayers(palette), ...labelLayers(palette)],
  };
}
