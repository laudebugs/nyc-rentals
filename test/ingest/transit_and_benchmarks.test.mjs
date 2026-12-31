import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeBoroughLowSeason,
  resolveHudFmrPath,
  transformAcsRow,
  transformHudFmrRow,
  transformStreetEasyRows,
} from "../../scripts/ingest/ingest_rent_benchmarks.mjs";
import {
  computeNearestTransitForBuildings,
  estimateWalkMinutes,
  extractTransitStops,
  formatLinesSearch,
  haversineMeters,
  normalizeTransitLines,
  packageTransitGeoJson,
} from "../../scripts/ingest/ingest_transit.mjs";

describe("NYC transit normalization, GeoJSON packaging, and nearest-stop matching", () => {
  it("normalizes multi-line strings and arrays so any single line matches reliably", () => {
    expect(normalizeTransitLines("A/C/E")).toEqual(["A", "C", "E"]);
    expect(normalizeTransitLines("1/2/3")).toEqual(["1", "2", "3"]);
    expect(normalizeTransitLines(["2", "1/3", "2"])).toEqual(["1", "2", "3"]);
    const search = formatLinesSearch(normalizeTransitLines("A/C/E"));
    expect(search).toBe("|A|C|E|");
    expect(search?.includes("|C|")).toBe(true);
    expect(search?.includes("|B|")).toBe(false);
  });

  it("computes Haversine distances and walking times accurately", () => {
    const meters = haversineMeters(40.758, -73.9855, 40.755, -73.9855);
    expect(meters).toBeGreaterThan(320);
    expect(meters).toBeLessThan(350);
    expect(estimateWalkMinutes(meters)).toBe(4);
    expect(estimateWalkMinutes(20)).toBe(1);
    expect(estimateWalkMinutes(0)).toBe(0);
  });

  it("packages transit GeoJSON layers preserving mode, color, bus service_class, and nullable Citi Bike capacity", () => {
    const bus = packageTransitGeoJson(
      { file: "bus-routes.geojson", mode: "bus", hasStops: false },
      {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [
                [-73.98, 40.75],
                [-73.97, 40.76],
              ],
            },
            properties: { route_id: "M15+", route_short_name: "M15-SBS", service_class: "SBS" },
          },
        ],
      },
    );
    expect(bus.type).toBe("FeatureCollection");
    expect(bus.features[0].properties.mode).toBe("bus");
    expect(bus.features[0].properties.color).toBe("#0078C6");
    expect(bus.features[0].properties.service_class).toBe("sbs");

    const citibike = packageTransitGeoJson(
      { file: "citibike.geojson", mode: "citibike", hasStops: true },
      {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [-73.985, 40.758] },
            properties: { station_id: "cb-1", name: "Broadway & W 48 St", capacity: 39 },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [-73.986, 40.759] },
            properties: { station_id: "cb-2", name: "Missing Capacity Dock", capacity: null },
          },
        ],
      },
    );
    expect(citibike.features[0].properties.capacity).toBe(39);
    expect(citibike.features[1].properties.capacity).toBeNull();
    const stops = extractTransitStops({ file: "citibike.geojson", mode: "citibike", hasStops: true }, citibike);
    expect(stops).toHaveLength(2);
    expect(stops[0].stop_id).toBe("citibike:cb-1");
    expect(stops[0].capacity).toBe(39);
    expect(stops[1].capacity).toBeNull();
  });

  it("matches each geocoded building to its nearest in-range stop per mode and falls back when beyond search radius", () => {
    const stops = [
      {
        stop_id: "subway:120",
        mode: "subway",
        name: "96 St",
        lines_json: JSON.stringify(["1", "2", "3"]),
        latitude: 40.7939,
        longitude: -73.9723,
      },
      {
        stop_id: "subway:121",
        mode: "subway",
        name: "86 St",
        lines_json: JSON.stringify(["1"]),
        latitude: 40.7886,
        longitude: -73.9762,
      },
      {
        // ~5.8 km away from 96 St; outside the 1500 m search radius
        stop_id: "ferry:4",
        mode: "ferry",
        name: "Hunters Point South",
        lines_json: null,
        latitude: 40.742,
        longitude: -73.961,
      },
    ];
    const inRange = computeNearestTransitForBuildings(
      [{ bbl: "1012430001", latitude: 40.7935, longitude: -73.972 }],
      stops,
      1500,
    );
    expect(inRange).toHaveLength(1);
    expect(inRange[0].mode).toBe("subway");
    expect(inRange[0].stop_id).toBe("subway:120");
    expect(inRange[0].walk_minutes).toBe(1);

    // Building in Staten Island (>20 km from all sample stops) still gets uncapped nearest-stop fallback
    const farAway = computeNearestTransitForBuildings(
      [{ bbl: "5000010001", latitude: 40.58, longitude: -74.15 }],
      stops,
      1500,
    );
    expect(farAway).toHaveLength(1);
    expect(farAway[0].bbl).toBe("5000010001");
    expect(farAway[0].distance_m).toBeGreaterThan(1500);
  });
});

describe("ACS, StreetEasy, and HUD FMR rent benchmarks", () => {
  it("parses ACS median gross rent paid, maps NYC county names to boroughs, and preserves null tracts", () => {
    const bronx = transformAcsRow({
      geoid: "36005000200",
      county: "Bronx",
      medianGrossRent: 2083,
      acsVintage: 2024,
      sourceUrl: "https://www2.census.gov/programs-surveys/acs/2024",
    });
    expect(bronx?.source_kind).toBe("acs_rent_paid");
    expect(bronx?.metric_label).toBe("ACS 2024 Median Gross Rent Paid");
    expect(bronx?.rent_all).toBe(2083);
    expect(bronx?.borough).toBe("Bronx");

    expect(transformAcsRow({ geoid: "36047000100", county: "Kings", medianGrossRent: 2400 })?.borough).toBe("Brooklyn");
    expect(transformAcsRow({ geoid: "36061000100", county: "New York", medianGrossRent: 3100 })?.borough).toBe(
      "Manhattan",
    );
    expect(transformAcsRow({ geoid: "36085000100", county: "Richmond", medianGrossRent: 1950 })?.borough).toBe(
      "Staten Island",
    );

    const missing = transformAcsRow({ geoid: "36005000100", county: "Bronx", medianGrossRent: null, acsVintage: 2024 });
    expect(missing?.rent_all).toBeNull();
  });

  it("pivots StreetEasy latest benchmarks without letting trailing null months wipe prior valid rents", () => {
    const { trends, latestBenchmarks } = transformStreetEasyRows([
      {
        areaName: "Astoria",
        borough: "Queens",
        areaType: "neighborhood",
        bedroomCount: "1",
        month: "2026-10",
        medianAskingRent: 2450,
        yoyChangePct: 3.1,
      },
      {
        areaName: "Astoria",
        borough: "Queens",
        areaType: "neighborhood",
        bedroomCount: "1",
        month: "2026-11",
        medianAskingRent: 2500,
        yoyChangePct: 4.2,
      },
      {
        areaName: "Astoria",
        borough: "Queens",
        areaType: "neighborhood",
        bedroomCount: "2",
        month: "2026-11",
        medianAskingRent: 3100,
        yoyChangePct: 5.0,
      },
      {
        areaName: "Astoria",
        borough: "Queens",
        areaType: "neighborhood",
        bedroomCount: "3+",
        month: "2026-12",
        medianAskingRent: null,
        yoyChangePct: null,
      },
    ]);
    expect(trends).toHaveLength(4);
    expect(latestBenchmarks).toHaveLength(1);
    const astoria = latestBenchmarks[0];
    expect(astoria.as_of_period).toBe("2026-11");
    expect(astoria.rent_1br).toBe(2500);
    expect(astoria.rent_2br).toBe(3100);
    expect(astoria.rent_studio).toBeNull();
    expect(astoria.rent_3br).toBeNull();
    expect(astoria.rent_all).toBeNull();
  });

  it("parses HUD ZIP SAFMR and prefers FY2027 file when present", () => {
    const safmr = transformHudFmrRow({
      zip: "10001",
      fy: 2026,
      grain: "zip-safmr",
      rentEfficiency: 3800,
      rent1BR: 3990,
      rent2BR: 4370,
      rent3BR: null,
      rent4BR: 5950,
    });
    expect(safmr?.source_kind).toBe("hud_safmr");
    expect(safmr?.fiscal_year).toBe(2026);
    expect(safmr?.rent_1br).toBe(3990);
    expect(safmr?.rent_3br).toBeNull();

    const dir = mkdtempSync(join(tmpdir(), "hud-fmr-test-"));
    try {
      expect(resolveHudFmrPath(dir)).toBe(join(dir, "rent-hud-fmr.jsonl"));
      writeFileSync(join(dir, "rent-hud-fmr-fy2027.jsonl"), "", "utf8");
      expect(resolveHudFmrPath(dir)).toBe(join(dir, "rent-hud-fmr-fy2027.jsonl"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("computes borough low-season rent months across calendar year boundaries", () => {
    const syntheticRows = [];
    const monthlyRents = [2800, 2820, 2950, 3100, 3150, 3250, 3300, 3320, 3200, 3100, 2900, 2850];
    for (const year of [2024, 2025]) {
      for (let m = 1; m <= 12; m += 1) {
        syntheticRows.push({
          areaName: "Brooklyn",
          borough: "Brooklyn",
          areaType: "borough",
          bedroomCount: "all",
          month: `${year}-${String(m).padStart(2, "0")}`,
          medianAskingRent: monthlyRents[m - 1],
        });
      }
    }
    const seasonality = computeBoroughLowSeason(syntheticRows, "2026-12-31");
    expect(seasonality).toHaveLength(1);
    expect(seasonality[0].borough).toBe("Brooklyn");
    expect(seasonality[0].low_season_start_month).toBe(11);
    expect(seasonality[0].low_season_end_month).toBe(3);
    expect(seasonality[0].sample_years).toBe(2);
  });
});
