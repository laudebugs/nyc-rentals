import { readFileSync } from "node:fs";
import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { FAMILY_COLORS, signsOf } from "../../src/lib/subway";
import type { Theme } from "../../src/lib/theme";
import { mapLookFor } from "../../src/web/map/maplibre";
import { MAP_PALETTES, type MapLook } from "../../src/web/map/palettes";
import { buildMapStyle } from "../../src/web/map/style";
import { showTransit } from "../../src/web/map/transit";
import { contrast } from "../contrast";

const LOOKS = Object.keys(MAP_PALETTES) as MapLook[];

describe("the map's colors", () => {
  it.each(LOOKS)("keep edges and names readable in the %s look", (look) => {
    const { land, water, park, road, ...colors } = MAP_PALETTES[look];
    for (const edge of [colors.waterLine, colors.parkLine, colors.buildingLine]) {
      expect(contrast(edge, land)).toBeGreaterThanOrEqual(3);
    }
    const names = [
      [colors.label, land],
      [colors.waterLabel, water],
      [colors.parkLabel, park],
      [colors.roadLabel, road],
    ];
    for (const [name, ground] of names) expect(contrast(name, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it.each<[Theme, boolean, MapLook]>([
    [{ look: "light", hasMoreContrast: false }, true, "light"],
    [{ look: "dark", hasMoreContrast: false }, false, "dark"],
    [{ look: "auto", hasMoreContrast: false }, true, "dark"],
    [{ look: "auto", hasMoreContrast: true }, false, "light-contrast"],
  ])("follow the theme %o on a device that prefers dark: %s", (theme, prefersDark, look) => {
    expect(mapLookFor(theme, prefersDark)).toBe(look);
  });

  it("use the subway's own colors, the same as the page", () => {
    const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");
    for (const [family, color] of Object.entries(FAMILY_COLORS)) {
      expect(css).toContain(`--bullet-${family}: ${color};`);
    }
  });
});

describe("signsOf", () => {
  it("gives an express the sign of its line, once, and drops what is no subway line", () => {
    expect(signsOf(["6", "6X", "F", "FX", "SIR", "LIRR"])).toEqual(["6", "F", "SIR"]);
  });
});

/** Remembers what was added, in the order it is drawn. */
function createFakeMap() {
  const sources: string[] = [];
  const layers = buildMapStyle("light", "https://example.com").layers.map(({ id }) => id);
  const map = {
    getLayer: (id: string) => (layers.includes(id) ? { id } : undefined),
    getSource: (id: string) => (sources.includes(id) ? { id } : undefined),
    addSource: (id: string) => sources.push(id),
    addLayer: ({ id }: { id: string }, below?: string) =>
      layers.splice(below ? layers.indexOf(below) : layers.length, 0, id),
    setLayoutProperty: vi.fn(),
    setFilter: vi.fn(),
  };
  return { map, sources, layers };
}

describe("showTransit", () => {
  const palette = MAP_PALETTES.light;
  it("loads the file of a kind of transit only once somebody asks for it", () => {
    vi.stubGlobal("window", { location: { origin: "https://example.com" } });
    const { map, sources, layers } = createFakeMap();
    const show = (visibleOverlays: ("subway" | "bus")[]) =>
      showTransit(map as unknown as MapLibreMap, palette, { visibleOverlays, busClasses: undefined });

    show(["subway"]);
    expect(sources).toEqual(["transit-subway-lines", "transit-subway-stations"]);

    show(["subway", "bus"]);
    expect(sources).toContain("transit-bus-routes");
    // A bus route lies under the subway, both lie under the names, and a stop lies over everything.
    const order = ["transit-bus-routes", "transit-subway-lines", "place-labels", "transit-subway-stations"];
    expect(layers.filter((id) => order.includes(id))).toEqual(order);

    show(["subway"]);
    expect(map.setLayoutProperty).toHaveBeenCalledWith("transit-bus-routes", "visibility", "none");
    vi.unstubAllGlobals();
  });
});
