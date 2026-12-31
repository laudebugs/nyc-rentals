import type { Bbox, BuildingClusterItem, BuildingSearchItem, BuildingSearchResponse } from "../../shared/types";
import {
  badRequest,
  jsonResponse,
  parseBboxParam,
  parseOptionalBoolParam,
  parseOptionalFloatParam,
  parseOptionalIntParam,
  parseOptionalMonthParam,
} from "./http";

const CLUSTER_ZOOM_THRESHOLD = 14;
const SPATIAL_BUCKET_SCALE = 100;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const AFFORDABLE_TYPES = new Set([
  "stabilized",
  "mitchell-lama",
  "housing-connect",
  "nychdc",
  "nycha",
  "nycha-private",
]);

const AMI_COLUMNS: Record<string, string> = {
  eli: "eli_units",
  vli: "vli_units",
  li: "li_units",
  mi: "mi_units",
  mid: "mid_units",
};

const TRANSIT_MODES = new Set(["subway", "bus", "rail", "ferry", "citibike"]);
const BUS_CLASSES = new Set(["local", "sbs", "express"]);

interface BuildingQueryFilters {
  bbox: Bbox | null;
  zoom: number | null;
  borough: string | null;
  q: string | null;
  minRent: number | null;
  maxRent: number | null;
  beds: number | null;
  underVoucherLimit: boolean | null;
  ownerTier: string | null;
  agentTier: string | null;
  directLeasing: boolean | null;
  affordableType: string | null;
  amiTier: string | null;
  elevator: boolean | null;
  minFloors: number | null;
  maxFloors: number | null;
  newDeed: boolean | null;
  minUnits: number | null;
  maxUnits: number | null;
  hasListings: boolean | null;
  hasContact: boolean | null;
  moveInMonth: string | null;
  transitLine: string | null;
  transitMode: string | null;
  busClass: string | null;
  maxWalkMin: number | null;
  limit: number;
  offset: number;
}

function parseSearchFilters(
  params: URLSearchParams,
): { ok: true; filters: BuildingQueryFilters } | { ok: false; error: string } {
  const bbox = parseBboxParam(params.get("bbox"));
  if (!bbox.ok) return bbox;
  const zoom = parseOptionalFloatParam(params, "zoom", { min: 0, max: 22 });
  if (!zoom.ok) return zoom;
  const minRent = parseOptionalIntParam(params, "minRent", { min: 0 });
  if (!minRent.ok) return minRent;
  const maxRent = parseOptionalIntParam(params, "maxRent", { min: 0 });
  if (!maxRent.ok) return maxRent;
  if (minRent.value !== null && maxRent.value !== null && minRent.value > maxRent.value) {
    return { ok: false, error: "Invalid rent range: minRent cannot exceed maxRent" };
  }
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 6 });
  if (!beds.ok) return beds;
  const minFloors = parseOptionalFloatParam(params, "minFloors", { min: 0 });
  if (!minFloors.ok) return minFloors;
  const maxFloors = parseOptionalFloatParam(params, "maxFloors", { min: 0 });
  if (!maxFloors.ok) return maxFloors;
  if (minFloors.value !== null && maxFloors.value !== null && minFloors.value > maxFloors.value) {
    return { ok: false, error: "Invalid floor range: minFloors cannot exceed maxFloors" };
  }
  const minUnits = parseOptionalIntParam(params, "minUnits", { min: 0 });
  if (!minUnits.ok) return minUnits;
  const maxUnits = parseOptionalIntParam(params, "maxUnits", { min: 0 });
  if (!maxUnits.ok) return maxUnits;
  if (minUnits.value !== null && maxUnits.value !== null && minUnits.value > maxUnits.value) {
    return { ok: false, error: "Invalid unit range: minUnits cannot exceed maxUnits" };
  }
  const maxWalkMin = parseOptionalIntParam(params, "maxWalkMin", { min: 1, max: 60 });
  if (!maxWalkMin.ok) return maxWalkMin;
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return limit;
  const offset = parseOptionalIntParam(params, "offset", { min: 0 });
  if (!offset.ok) return offset;

  const boolFields = [
    "underVoucherLimit",
    "directLeasing",
    "elevator",
    "newDeed",
    "hasListings",
    "hasContact",
  ] as const;
  const bools: Record<(typeof boolFields)[number], boolean | null> = {
    underVoucherLimit: null,
    directLeasing: null,
    elevator: null,
    newDeed: null,
    hasListings: null,
    hasContact: null,
  };
  for (const field of boolFields) {
    const parsed = parseOptionalBoolParam(params, field);
    if (!parsed.ok) return parsed;
    bools[field] = parsed.value;
  }

  const moveInMonth = parseOptionalMonthParam(params, "moveInMonth");
  if (!moveInMonth.ok) return moveInMonth;

  const affordableType = params.get("affordableType")?.trim().toLowerCase() || null;
  if (affordableType && !AFFORDABLE_TYPES.has(affordableType)) {
    return { ok: false, error: `Invalid affordableType: ${affordableType}` };
  }
  const amiTier = params.get("amiTier")?.trim().toLowerCase() || null;
  if (amiTier && !AMI_COLUMNS[amiTier]) {
    return { ok: false, error: `Invalid amiTier: ${amiTier}` };
  }
  const transitMode = params.get("transitMode")?.trim().toLowerCase() || null;
  if (transitMode && !TRANSIT_MODES.has(transitMode)) {
    return { ok: false, error: `Invalid transitMode: ${transitMode}` };
  }
  const busClass = params.get("busClass")?.trim().toLowerCase() || null;
  if (busClass && !BUS_CLASSES.has(busClass)) {
    return { ok: false, error: `Invalid busClass: ${busClass}` };
  }

  return {
    ok: true,
    filters: {
      bbox: bbox.value,
      zoom: zoom.value,
      borough: params.get("borough")?.trim() || null,
      q: params.get("q")?.trim() || null,
      minRent: minRent.value,
      maxRent: maxRent.value,
      beds: beds.value,
      underVoucherLimit: bools.underVoucherLimit,
      ownerTier: params.get("ownerTier")?.trim() || null,
      agentTier: params.get("agentTier")?.trim() || null,
      directLeasing: bools.directLeasing,
      affordableType,
      amiTier,
      elevator: bools.elevator,
      minFloors: minFloors.value,
      maxFloors: maxFloors.value,
      newDeed: bools.newDeed,
      minUnits: minUnits.value,
      maxUnits: maxUnits.value,
      hasListings: bools.hasListings,
      hasContact: bools.hasContact,
      moveInMonth: moveInMonth.value,
      transitLine: params.get("transitLine")?.trim().toUpperCase() || null,
      transitMode,
      busClass,
      maxWalkMin: maxWalkMin.value,
      limit: limit.value ?? DEFAULT_LIMIT,
      offset: offset.value ?? 0,
    },
  };
}

function voucherColumnForBeds(beds: number | null): string {
  if (beds === 0) return "rent_studio";
  if (beds === 2) return "rent_2br";
  if (beds === 3) return "rent_3br";
  if (beds !== null && beds >= 4) return "rent_4br";
  return "rent_1br";
}

function appendAffordabilityClauses(f: BuildingQueryFilters, clauses: string[]) {
  if (f.affordableType === "stabilized") {
    clauses.push("b.rgb_stabilized = 1");
  } else if (f.affordableType === "mitchell-lama") {
    clauses.push("EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.is_mitchell_lama = 1)");
  } else if (f.affordableType === "housing-connect") {
    clauses.push(
      "EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.pathway_kind = 'open-lottery' AND ap.open_now = 1)",
    );
  } else if (f.affordableType === "nychdc") {
    clauses.push("EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.nychdc_rerental = 1)");
  } else if (f.affordableType === "nycha") {
    clauses.push("EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.is_nycha = 1)");
  } else if (f.affordableType === "nycha-private") {
    clauses.push(
      "EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.is_nycha = 1 AND ap.nycha_privately_managed = 1)",
    );
  }

  if (f.amiTier) {
    const col = AMI_COLUMNS[f.amiTier];
    clauses.push(`EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.${col} > 0)`);
  }
}

function appendTransitClauses(f: BuildingQueryFilters, clauses: string[], binds: unknown[]) {
  if (!f.transitLine && !f.transitMode && !f.busClass && f.maxWalkMin === null) return;
  const subClauses = ["nt.bbl = b.bbl"];
  if (f.transitMode) {
    subClauses.push("nt.mode = ?");
    binds.push(f.transitMode);
  }
  if (f.maxWalkMin !== null) {
    subClauses.push("nt.walk_minutes <= ?");
    binds.push(f.maxWalkMin);
  }
  if (f.transitLine) {
    subClauses.push("ts.lines_search LIKE ?");
    binds.push(`%|${f.transitLine}|%`);
  }
  if (f.busClass) {
    subClauses.push("ts.service_class = ?");
    binds.push(f.busClass);
  }
  clauses.push(
    `EXISTS (SELECT 1 FROM building_nearest_transit nt JOIN transit_stops ts ON ts.stop_id = nt.stop_id WHERE ${subClauses.join(" AND ")})`,
  );
}

function buildWhereClause(f: BuildingQueryFilters): { whereSql: string; binds: unknown[] } {
  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (f.bbox) {
    clauses.push("b.lat_bucket BETWEEN ? AND ? AND b.lon_bucket BETWEEN ? AND ?");
    binds.push(
      Math.floor(f.bbox.south * SPATIAL_BUCKET_SCALE),
      Math.floor(f.bbox.north * SPATIAL_BUCKET_SCALE),
      Math.floor(f.bbox.west * SPATIAL_BUCKET_SCALE),
      Math.floor(f.bbox.east * SPATIAL_BUCKET_SCALE),
    );
    clauses.push("b.latitude BETWEEN ? AND ? AND b.longitude BETWEEN ? AND ?");
    binds.push(f.bbox.south, f.bbox.north, f.bbox.west, f.bbox.east);
  }
  if (f.borough) {
    clauses.push("LOWER(b.borough) = LOWER(?)");
    binds.push(f.borough);
  }
  if (f.q) {
    const like = `%${f.q.toLowerCase()}%`;
    clauses.push("(LOWER(b.address) LIKE ? OR b.zipcode = ? OR b.bbl = ?)");
    binds.push(like, f.q, f.q);
  }
  if (f.minRent !== null) {
    clauses.push("COALESCE(b.observed_rent_max, b.observed_rent_median) >= ?");
    binds.push(f.minRent);
  }
  if (f.maxRent !== null) {
    clauses.push("COALESCE(b.observed_rent_min, b.observed_rent_median) <= ?");
    binds.push(f.maxRent);
  }
  if (f.beds !== null) {
    clauses.push(
      "EXISTS (SELECT 1 FROM listings l WHERE COALESCE(l.billing_bbl, l.bbl) = b.bbl AND l.status = 'active' AND l.geo_valid = 1 AND ROUND(l.beds) = ?)",
    );
    binds.push(f.beds);
  }
  if (f.underVoucherLimit) {
    const col = voucherColumnForBeds(f.beds);
    clauses.push(
      `EXISTS (SELECT 1 FROM rent_benchmarks rb WHERE rb.source_kind = 'hud_safmr' AND rb.geo_key = b.zipcode AND rb.${col} IS NOT NULL AND COALESCE(b.observed_rent_min, b.observed_rent_median) <= rb.${col})`,
    );
  }
  if (f.ownerTier) {
    clauses.push("b.owner_tier = ?");
    binds.push(f.ownerTier);
  }
  if (f.agentTier) {
    clauses.push("b.agent_tier = ?");
    binds.push(f.agentTier);
  }
  if (f.directLeasing) {
    clauses.push(
      "(EXISTS (SELECT 1 FROM building_leasing_portals p WHERE p.bbl = b.bbl) OR EXISTS (SELECT 1 FROM building_entities be JOIN entities e ON e.entity_id = be.entity_id JOIN entity_application_policies ep ON LOWER(ep.entity_name) = LOWER(e.display_name) WHERE be.bbl = b.bbl AND ep.direct_leasing = 1))",
    );
  }
  if (f.elevator === true) clauses.push("b.building_category = 'elevator'");
  if (f.elevator === false) clauses.push("b.building_category = 'walk-up'");
  if (f.minFloors !== null) {
    clauses.push("b.num_floors >= ?");
    binds.push(f.minFloors);
  }
  if (f.maxFloors !== null) {
    clauses.push("b.num_floors <= ?");
    binds.push(f.maxFloors);
  }
  if (f.newDeed) {
    clauses.push(
      "EXISTS (SELECT 1 FROM building_attributes_and_freshness af WHERE af.bbl = b.bbl AND af.new_deed_flag = 1)",
    );
  }
  if (f.minUnits !== null) {
    clauses.push("b.units_res >= ?");
    binds.push(f.minUnits);
  }
  if (f.maxUnits !== null) {
    clauses.push("b.units_res <= ?");
    binds.push(f.maxUnits);
  }
  if (f.hasListings === true) clauses.push("b.active_listing_count > 0");
  if (f.hasListings === false) clauses.push("b.active_listing_count = 0");
  if (f.hasContact === true) clauses.push("b.has_direct_contact = 1");
  if (f.hasContact === false) clauses.push("b.has_direct_contact = 0");
  if (f.moveInMonth) {
    clauses.push(
      "EXISTS (SELECT 1 FROM listings l WHERE COALESCE(l.billing_bbl, l.bbl) = b.bbl AND l.status = 'active' AND l.geo_valid = 1 AND (substr(l.available_date, 1, 7) = ? OR substr(l.move_out_date, 1, 7) = ?))",
    );
    binds.push(f.moveInMonth, f.moveInMonth);
  }

  appendAffordabilityClauses(f, clauses);
  appendTransitClauses(f, clauses, binds);

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
    binds,
  };
}

interface BuildingDbRow {
  bbl: string;
  bin: string | null;
  borough: string;
  address: string | null;
  zipcode: string | null;
  latitude: number | null;
  longitude: number | null;
  bldg_class: string | null;
  building_category: string;
  units_res: number;
  num_floors: number | null;
  year_built: number | null;
  is_condo: number;
  rgb_stabilized: number;
  owner_tier: string;
  agent_tier: string;
  observed_rent_min: number | null;
  observed_rent_median: number | null;
  observed_rent_max: number | null;
  active_listing_count: number;
  forward_dated_count: number;
  has_direct_contact: number;
}

function mapBuildingRow(row: BuildingDbRow): BuildingSearchItem {
  return {
    bbl: row.bbl,
    bin: row.bin,
    borough: row.borough,
    address: row.address,
    zipcode: row.zipcode,
    latitude: row.latitude,
    longitude: row.longitude,
    bldgClass: row.bldg_class,
    buildingCategory: row.building_category ?? "unknown",
    unitsRes: row.units_res,
    numFloors: row.num_floors,
    yearBuilt: row.year_built,
    isCondo: row.is_condo === 1,
    rgbStabilized: row.rgb_stabilized === 1,
    ownerTier: row.owner_tier,
    agentTier: row.agent_tier,
    observedRentMin: row.observed_rent_min,
    observedRentMedian: row.observed_rent_median,
    observedRentMax: row.observed_rent_max,
    activeListingCount: row.active_listing_count,
    forwardDatedCount: row.forward_dated_count,
    hasDirectContact: row.has_direct_contact === 1,
  };
}

export async function handleSearchBuildings(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const url = new URL(request.url);
  const parsed = parseSearchFilters(url.searchParams);
  if (!parsed.ok) return badRequest(parsed.error);

  const f = parsed.filters;
  const { whereSql, binds } = buildWhereClause(f);

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM buildings b ${whereSql}`)
    .bind(...binds)
    .first<{ total: number }>();
  const total = countRow?.total ?? 0;

  if (f.zoom !== null && f.zoom < CLUSTER_ZOOM_THRESHOLD) {
    const bucketStep = f.zoom <= 11 ? 3 : f.zoom <= 12 ? 2 : 1;
    const clusterSql = `
      SELECT
        CAST(b.lat_bucket / ? AS INTEGER) AS grid_lat,
        CAST(b.lon_bucket / ? AS INTEGER) AS grid_lon,
        AVG(b.latitude) AS avg_lat,
        AVG(b.longitude) AS avg_lon,
        COUNT(*) AS count,
        SUM(CASE WHEN b.active_listing_count > 0 THEN 1 ELSE 0 END) AS with_listings,
        SUM(CASE WHEN b.has_direct_contact = 1 THEN 1 ELSE 0 END) AS with_contact,
        MIN(b.observed_rent_min) AS min_rent,
        MAX(b.observed_rent_max) AS max_rent
      FROM buildings b
      ${whereSql}
      GROUP BY grid_lat, grid_lon
      ORDER BY count DESC
      LIMIT ?
    `;
    const result = await db
      .prepare(clusterSql)
      .bind(bucketStep, bucketStep, ...binds, MAX_LIMIT)
      .all<{
        grid_lat: number;
        grid_lon: number;
        avg_lat: number;
        avg_lon: number;
        count: number;
        with_listings: number;
        with_contact: number;
        min_rent: number | null;
        max_rent: number | null;
      }>();

    const clusters: BuildingClusterItem[] = (result.results ?? []).map((row) => ({
      clusterId: `${bucketStep}:${row.grid_lat}:${row.grid_lon}`,
      latitude: Number(row.avg_lat.toFixed(5)),
      longitude: Number(row.avg_lon.toFixed(5)),
      count: row.count,
      withListingsCount: row.with_listings ?? 0,
      withContactCount: row.with_contact ?? 0,
      minRent: row.min_rent,
      maxRent: row.max_rent,
    }));

    const payload: BuildingSearchResponse = {
      mode: "clusters",
      total,
      limit: MAX_LIMIT,
      offset: 0,
      clusters,
    };
    return jsonResponse(payload, { omitBody });
  }

  const listSql = `
    SELECT
      b.bbl, b.bin, b.borough, b.address, b.zipcode, b.latitude, b.longitude,
      b.bldg_class, b.building_category, b.units_res, b.num_floors, b.year_built,
      b.is_condo, b.rgb_stabilized, b.owner_tier, b.agent_tier,
      b.observed_rent_min, b.observed_rent_median, b.observed_rent_max,
      b.active_listing_count, b.forward_dated_count, b.has_direct_contact
    FROM buildings b
    ${whereSql}
    ORDER BY b.active_listing_count DESC, b.units_res DESC, b.bbl ASC
    LIMIT ? OFFSET ?
  `;
  const rows = await db
    .prepare(listSql)
    .bind(...binds, f.limit, f.offset)
    .all<BuildingDbRow>();

  const payload: BuildingSearchResponse = {
    mode: "buildings",
    total,
    limit: f.limit,
    offset: f.offset,
    buildings: (rows.results ?? []).map(mapBuildingRow),
  };
  return jsonResponse(payload, { omitBody });
}
