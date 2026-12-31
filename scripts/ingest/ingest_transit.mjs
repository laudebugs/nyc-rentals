#!/usr/bin/env node
/**
 * Packages NYC multi-mode transit GeoJSON layers for R2 and generates D1 SQL seeds
 * for `transit_stops` and `building_nearest_transit`.
 *
 * Usage:
 *   node scripts/ingest/ingest_transit.mjs --research-dir <path> --out-dir <path> --r2-out-dir <path> [--limit <n>] [--retrieved-on YYYY-MM-DD]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MIN_RESIDENTIAL_UNITS, parseOptionalNumber, toSpatialBucket } from "./pluto_geo.mjs";
import { getDefaultResearchDir, readJsonl, writeSqlChunks } from "./sql-helpers.mjs";

const EARTH_RADIUS_METERS = 6_371_000;
const WALK_METERS_PER_MINUTE = 80;
const DEFAULT_MAX_SEARCH_METERS = 2_500;
// Conservative lower bound on 0.01° east-west cell width at NYC latitude (~844 m)
const MIN_GRID_CELL_METERS = 800;
const DEFAULT_RETRIEVED_ON = "2026-12-31";

const DEFAULT_MODE_COLORS = {
  subway: "#0039A6",
  bus: "#0078C6",
  rail: "#00985F",
  ferry: "#FF6B00",
  citibike: "#0055B8",
};

const SUBWAY_LINE_COLORS = {
  1: "#EE352E",
  2: "#EE352E",
  3: "#EE352E",
  4: "#00933C",
  5: "#00933C",
  6: "#00933C",
  7: "#B933AD",
  A: "#0039A6",
  C: "#0039A6",
  E: "#0039A6",
  B: "#FF6319",
  D: "#FF6319",
  F: "#FF6319",
  M: "#FF6319",
  G: "#6CBE45",
  J: "#996633",
  Z: "#996633",
  L: "#A7A9AC",
  N: "#FCCC0A",
  Q: "#FCCC0A",
  R: "#FCCC0A",
  W: "#FCCC0A",
  S: "#808183",
  SIR: "#0039A6",
};

const TRANSIT_LAYERS = [
  { file: "subway-lines.geojson", mode: "subway", hasStops: false },
  { file: "subway-stations.geojson", mode: "subway", hasStops: true },
  { file: "bus-routes.geojson", mode: "bus", hasStops: false },
  { file: "commuter-rail.geojson", mode: "rail", hasStops: false },
  { file: "ferry.geojson", mode: "ferry", hasStops: true },
  { file: "citibike.geojson", mode: "citibike", hasStops: true },
];

export function normalizeTransitLines(rawLines) {
  if (!rawLines) return [];
  const rawList = Array.isArray(rawLines) ? rawLines : [rawLines];
  const tokens = new Set();
  for (const entry of rawList) {
    if (!entry) continue;
    for (const part of String(entry).split(/[/,\s]+/)) {
      const cleaned = part.trim().toUpperCase();
      if (cleaned) tokens.add(cleaned);
    }
  }
  return [...tokens].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function formatLinesSearch(lines) {
  if (!lines?.length) return null;
  return `|${lines.join("|")}|`;
}

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateWalkMinutes(distanceMeters) {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return 0;
  return Math.max(1, Math.round(distanceMeters / WALK_METERS_PER_MINUTE));
}

function resolveFeatureColor(mode, props, normalizedLines) {
  if (props?.color) return String(props.color).trim();
  if (mode === "subway" && normalizedLines.length) {
    return SUBWAY_LINE_COLORS[normalizedLines[0]] ?? DEFAULT_MODE_COLORS.subway;
  }
  return DEFAULT_MODE_COLORS[mode] ?? "#555555";
}

function parseCitibikeCapacity(rawCapacity) {
  const parsed = parseOptionalNumber(rawCapacity);
  return parsed !== null ? Math.round(parsed) : null;
}

export function packageTransitGeoJson(layerSpec, rawGeoJson) {
  if (rawGeoJson?.type !== "FeatureCollection" || !Array.isArray(rawGeoJson.features)) {
    throw new Error(`Invalid GeoJSON FeatureCollection for ${layerSpec.file}`);
  }
  const features = rawGeoJson.features
    .filter((feature) => feature?.type === "Feature" && feature?.geometry?.type)
    .map((feature) => {
      const props = { ...(feature.properties ?? {}) };
      const lines = normalizeTransitLines(props.lines ?? props.route_short_name ?? props.route_id);
      const nextProps = {
        ...props,
        mode: layerSpec.mode,
        color: resolveFeatureColor(layerSpec.mode, props, lines),
      };
      if (lines.length) {
        nextProps.lines = lines;
      }
      if (layerSpec.mode === "bus") {
        nextProps.service_class = props.service_class ? String(props.service_class).toLowerCase() : "local";
      }
      if (layerSpec.mode === "citibike") {
        nextProps.capacity = parseCitibikeCapacity(props.capacity);
      }
      return {
        type: "Feature",
        geometry: feature.geometry,
        properties: nextProps,
      };
    });

  return { type: "FeatureCollection", features };
}

export function extractTransitStops(layerSpec, packagedGeoJson, retrievedOn = DEFAULT_RETRIEVED_ON) {
  if (!layerSpec.hasStops) return [];
  const stops = [];
  const seen = new Set();

  for (const feature of packagedGeoJson.features) {
    if (feature.geometry?.type !== "Point") continue;
    const coords = feature.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const longitude = Number(coords[0]);
    const latitude = Number(coords[1]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    const props = feature.properties ?? {};
    const rawId = props.stop_id ?? props.station_id ?? `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
    const stopId = `${layerSpec.mode}:${String(rawId).trim()}`;
    if (seen.has(stopId)) continue;
    seen.add(stopId);

    const lines = normalizeTransitLines(props.lines);
    const capacity = layerSpec.mode === "citibike" ? parseCitibikeCapacity(props.capacity) : null;

    stops.push({
      stop_id: stopId,
      mode: layerSpec.mode,
      name: String(props.name ?? stopId).trim(),
      agency: props.agency ?? props.operator ?? (layerSpec.mode === "citibike" ? "Citi Bike" : null),
      service_class: layerSpec.mode === "bus" ? (props.service_class ?? "local") : null,
      capacity,
      lines_json: lines.length ? JSON.stringify(lines) : null,
      lines_search: formatLinesSearch(lines),
      color: props.color ?? DEFAULT_MODE_COLORS[layerSpec.mode] ?? null,
      latitude,
      longitude,
      lat_bucket: toSpatialBucket(latitude),
      lon_bucket: toSpatialBucket(longitude),
      retrieved_on: retrievedOn,
    });
  }
  return stops;
}

function buildSpatialGridsByMode(stops) {
  const byMode = new Map();
  for (const stop of stops) {
    let entry = byMode.get(stop.mode);
    if (!entry) {
      entry = { grid: new Map(), stops: [] };
      byMode.set(stop.mode, entry);
    }
    entry.stops.push(stop);
    const key = `${toSpatialBucket(stop.latitude)},${toSpatialBucket(stop.longitude)}`;
    let bucket = entry.grid.get(key);
    if (!bucket) {
      bucket = [];
      entry.grid.set(key, bucket);
    }
    bucket.push(stop);
  }
  return byMode;
}

function findNearestStopInGrid(grid, latitude, longitude, maxDistanceMeters) {
  const baseLat = toSpatialBucket(latitude);
  const baseLon = toSpatialBucket(longitude);
  const maxRing = Math.max(1, Math.ceil(maxDistanceMeters / MIN_GRID_CELL_METERS));
  let bestStop = null;
  let bestDist = maxDistanceMeters;

  for (let ring = 0; ring <= maxRing; ring += 1) {
    for (let dLat = -ring; dLat <= ring; dLat += 1) {
      for (let dLon = -ring; dLon <= ring; dLon += 1) {
        // perimeter cells only
        if (ring > 0 && Math.abs(dLat) < ring && Math.abs(dLon) < ring) continue;
        const bucket = grid.get(`${baseLat + dLat},${baseLon + dLon}`);
        if (!bucket) continue;
        for (const stop of bucket) {
          const dist = haversineMeters(latitude, longitude, stop.latitude, stop.longitude);
          if (dist < bestDist) {
            bestDist = dist;
            bestStop = stop;
          }
        }
      }
    }
    if (bestStop && ring * MIN_GRID_CELL_METERS > bestDist) break;
  }

  return bestStop ? { stop: bestStop, distanceMeters: bestDist } : null;
}

function findUncappedNearestStop(stops, latitude, longitude) {
  let bestStop = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const stop of stops) {
    const dist = haversineMeters(latitude, longitude, stop.latitude, stop.longitude);
    if (dist < bestDist) {
      bestDist = dist;
      bestStop = stop;
    }
  }
  return bestStop ? { stop: bestStop, distanceMeters: bestDist } : null;
}

function buildNearestRow(bbl, mode, match) {
  const distRounded = Math.round(match.distanceMeters);
  return {
    bbl: String(bbl),
    mode,
    stop_id: match.stop.stop_id,
    stop_name: match.stop.name,
    lines_json: match.stop.lines_json,
    distance_m: distRounded,
    walk_minutes: estimateWalkMinutes(distRounded),
  };
}

/**
 * Matches each geocoded building to its nearest transit stop per mode within `maxDistanceMeters`.
 * If a building has no stop within that radius across all modes, falls back to an uncapped
 * nearest-stop scan so every geocoded building receives nearest-transit metadata.
 */
export function computeNearestTransitForBuildings(buildings, stops, maxDistanceMeters = DEFAULT_MAX_SEARCH_METERS) {
  const gridsByMode = buildSpatialGridsByMode(stops);
  const rows = [];

  for (const building of buildings) {
    const lat = Number(building.latitude);
    const lon = Number(building.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    let matchedAny = false;
    for (const [mode, { grid }] of gridsByMode.entries()) {
      const match = findNearestStopInGrid(grid, lat, lon, maxDistanceMeters);
      if (!match) continue;
      matchedAny = true;
      rows.push(buildNearestRow(building.bbl, mode, match));
    }

    if (!matchedAny && stops.length > 0) {
      const fallback = findUncappedNearestStop(stops, lat, lon);
      if (fallback) {
        rows.push(buildNearestRow(building.bbl, fallback.stop.mode, fallback));
      }
    }
  }
  return rows;
}

function parseCliArgs(argv) {
  const opts = {
    researchDir: getDefaultResearchDir(),
    outDir: ".wrangler/seed",
    r2OutDir: ".wrangler/r2/transit",
    limit: null,
    retrievedOn: DEFAULT_RETRIEVED_ON,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--research-dir" && argv[i + 1]) {
      i += 1;
      opts.researchDir = argv[i];
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      i += 1;
      opts.outDir = argv[i];
    } else if (argv[i] === "--r2-out-dir" && argv[i + 1]) {
      i += 1;
      opts.r2OutDir = argv[i];
    } else if (argv[i] === "--limit" && argv[i + 1]) {
      i += 1;
      opts.limit = Number(argv[i]);
    } else if (argv[i] === "--retrieved-on" && argv[i + 1]) {
      i += 1;
      opts.retrievedOn = argv[i];
    }
  }
  return opts;
}

function loadTransitProvenance(transitDir, fallbackRetrievedOn) {
  const sourcesPath = join(transitDir, "sources.json");
  if (!existsSync(sourcesPath)) {
    return { sourceUrl: "https://new.mta.info/developers", retrievedOn: fallbackRetrievedOn };
  }
  try {
    const parsed = JSON.parse(readFileSync(sourcesPath, "utf8"));
    return {
      sourceUrl: parsed.sourceUrl ?? parsed.subway?.sourceUrl ?? "https://new.mta.info/developers",
      retrievedOn: parsed.retrievedOn ?? fallbackRetrievedOn,
    };
  } catch {
    return { sourceUrl: "https://new.mta.info/developers", retrievedOn: fallbackRetrievedOn };
  }
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const transitDir = join(opts.researchDir, "data/enrichment/transit");
  mkdirSync(opts.outDir, { recursive: true });
  mkdirSync(opts.r2OutDir, { recursive: true });

  const provenance = loadTransitProvenance(transitDir, opts.retrievedOn);
  const allStops = [];
  let totalFeatures = 0;
  for (const layer of TRANSIT_LAYERS) {
    const srcPath = join(transitDir, layer.file);
    if (!existsSync(srcPath)) continue;
    const raw = JSON.parse(readFileSync(srcPath, "utf8"));
    const packaged = packageTransitGeoJson(layer, raw);
    totalFeatures += packaged.features.length;
    writeFileSync(join(opts.r2OutDir, layer.file), JSON.stringify(packaged), "utf8");
    allStops.push(...extractTransitStops(layer, packaged, provenance.retrievedOn));
  }

  const buildings = [];
  for await (const row of readJsonl(join(opts.researchDir, "data/enrichment/pluto-geo.jsonl"))) {
    if (Number(row.unitsres ?? 0) < MIN_RESIDENTIAL_UNITS) continue;
    if (row.latitude == null || row.longitude == null) continue;
    buildings.push(row);
    if (opts.limit && buildings.length >= opts.limit) break;
  }

  const nearestRows = computeNearestTransitForBuildings(buildings, allStops);
  const sources = [
    {
      source_id: "nyc-transit-layers",
      name: "NYC Multi-Mode Transit (MTA Subway/Bus/Rail, NYC Ferry, Citi Bike)",
      source_url: provenance.sourceUrl,
      record_count: totalFeatures,
      retrieved_on: provenance.retrievedOn,
    },
  ];

  writeSqlChunks(opts.outDir, "20-transit-stops", "transit_stops", allStops);
  writeSqlChunks(opts.outDir, "21-nearest-transit", "building_nearest_transit", nearestRows);
  writeSqlChunks(opts.outDir, "22-transit-sources", "data_sources", sources);

  console.log(
    `Transit ready: ${totalFeatures} R2 features in ${opts.r2OutDir}, ${allStops.length} stops, ${nearestRows.length} nearest-stop links`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
