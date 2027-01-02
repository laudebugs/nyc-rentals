import type {
  Bbox,
  BuildingClusterItem,
  BuildingSearchItem,
  BuildingSearchResponse,
  BuildingSearchSummary,
  MatchingHomes,
} from "../../shared/types";
import { appendAddressSearch } from "./address-search";
import { findDirectLeasingAgentIds } from "./agents";
import {
  badRequest,
  jsonResponse,
  parseBboxParam,
  parseOffsetParam,
  parseOptionalBoolParam,
  parseOptionalEnumListParam,
  parseOptionalEnumParam,
  parseOptionalFloatParam,
  parseOptionalIntParam,
  parseOptionalMonthParam,
} from "./http";
import {
  AMI_COLUMNS,
  appendBboxClauses,
  BUS_CLASSES,
  nullableNumber,
  nullableString,
  OPENING_WINDOW_KEYS,
  openingClause,
  TRANSIT_MODES,
} from "./query-helpers";

const CLUSTER_ZOOM_THRESHOLD = 14;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** More groups than the largest screens hold, so none goes missing. */
const MAX_CLUSTERS = 1000;

const OWNER_TIERS = new Set(["single-building", "small", "mid-size", "large", "unknown"]);
const AGENT_TIERS = new Set(["self-managed", "small", "mid-size", "large", "institutional"]);
const AMI_TIER_KEYS = new Set(Object.keys(AMI_COLUMNS));
const AFFORDABLE_TYPES = new Set([
  "stabilized",
  "mitchell-lama",
  "housing-connect",
  "nychdc",
  "nycha",
  "nycha-private",
  "production",
]);

interface BuildingQueryFilters {
  bbox: Bbox | null;
  zoom: number | null;
  borough: string | null;
  q: string | null;
  minRent: number | null;
  maxRent: number | null;
  beds: number | null;
  underVoucherLimit: boolean | null;
  ownerTiers: string[];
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
  opens: string | null;
  transitLine: string | null;
  transitMode: string | null;
  busClass: string | null;
  maxWalkMin: number | null;
  limit: number;
  offset: number;
}

function parseNumericRanges(params: URLSearchParams) {
  const zoom = parseOptionalFloatParam(params, "zoom", { min: 0, max: 22 });
  if (!zoom.ok) return zoom;
  const minRent = parseOptionalIntParam(params, "minRent", { min: 0 });
  if (!minRent.ok) return minRent;
  const maxRent = parseOptionalIntParam(params, "maxRent", { min: 0 });
  if (!maxRent.ok) return maxRent;
  if (minRent.value !== null && maxRent.value !== null && minRent.value > maxRent.value) {
    return { ok: false as const, error: "Invalid rent range: minRent cannot exceed maxRent" };
  }
  const minFloors = parseOptionalFloatParam(params, "minFloors", { min: 0 });
  if (!minFloors.ok) return minFloors;
  const maxFloors = parseOptionalFloatParam(params, "maxFloors", { min: 0 });
  if (!maxFloors.ok) return maxFloors;
  if (minFloors.value !== null && maxFloors.value !== null && minFloors.value > maxFloors.value) {
    return { ok: false as const, error: "Invalid floor range: minFloors cannot exceed maxFloors" };
  }
  const minUnits = parseOptionalIntParam(params, "minUnits", { min: 0 });
  if (!minUnits.ok) return minUnits;
  const maxUnits = parseOptionalIntParam(params, "maxUnits", { min: 0 });
  if (!maxUnits.ok) return maxUnits;
  if (minUnits.value !== null && maxUnits.value !== null && minUnits.value > maxUnits.value) {
    return { ok: false as const, error: "Invalid unit range: minUnits cannot exceed maxUnits" };
  }
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 6 });
  if (!beds.ok) return beds;
  const maxWalkMin = parseOptionalIntParam(params, "maxWalkMin", { min: 1, max: 60 });
  if (!maxWalkMin.ok) return maxWalkMin;
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return limit;
  const offset = parseOffsetParam(params);
  if (!offset.ok) return offset;

  return {
    ok: true as const,
    value: {
      zoom: zoom.value,
      minRent: minRent.value,
      maxRent: maxRent.value,
      beds: beds.value,
      minFloors: minFloors.value,
      maxFloors: maxFloors.value,
      minUnits: minUnits.value,
      maxUnits: maxUnits.value,
      maxWalkMin: maxWalkMin.value,
      limit: limit.value ?? DEFAULT_LIMIT,
      offset: offset.value ?? 0,
    },
  };
}

function parseSearchFilters(
  params: URLSearchParams,
): { ok: true; filters: BuildingQueryFilters } | { ok: false; error: string } {
  const bbox = parseBboxParam(params.get("bbox"));
  if (!bbox.ok) return bbox;
  const nums = parseNumericRanges(params);
  if (!nums.ok) return nums;
  const moveInMonth = parseOptionalMonthParam(params, "moveInMonth");
  if (!moveInMonth.ok) return moveInMonth;

  const opens = parseOptionalEnumParam(params, "opens", OPENING_WINDOW_KEYS);
  if (!opens.ok) return opens;
  const ownerTiers = parseOptionalEnumListParam(params, "ownerTier", OWNER_TIERS);
  if (!ownerTiers.ok) return ownerTiers;
  const agentTier = parseOptionalEnumParam(params, "agentTier", AGENT_TIERS);
  if (!agentTier.ok) return agentTier;
  const affordableType = parseOptionalEnumParam(params, "affordableType", AFFORDABLE_TYPES);
  if (!affordableType.ok) return affordableType;
  const amiTier = parseOptionalEnumParam(params, "amiTier", AMI_TIER_KEYS);
  if (!amiTier.ok) return amiTier;
  const transitMode = parseOptionalEnumParam(params, "transitMode", TRANSIT_MODES);
  if (!transitMode.ok) return transitMode;
  const busClass = parseOptionalEnumParam(params, "busClass", BUS_CLASSES);
  if (!busClass.ok) return busClass;

  const underVoucherLimit = parseOptionalBoolParam(params, "underVoucherLimit");
  if (!underVoucherLimit.ok) return underVoucherLimit;
  const directLeasing = parseOptionalBoolParam(params, "directLeasing");
  if (!directLeasing.ok) return directLeasing;
  const elevator = parseOptionalBoolParam(params, "elevator");
  if (!elevator.ok) return elevator;
  const newDeed = parseOptionalBoolParam(params, "newDeed");
  if (!newDeed.ok) return newDeed;
  const hasListings = parseOptionalBoolParam(params, "hasListings");
  if (!hasListings.ok) return hasListings;
  const hasContact = parseOptionalBoolParam(params, "hasContact");
  if (!hasContact.ok) return hasContact;

  return {
    ok: true,
    filters: {
      bbox: bbox.value,
      ...nums.value,
      borough: params.get("borough")?.trim() || null,
      q: params.get("q")?.trim() || null,
      ownerTiers: ownerTiers.value,
      agentTier: agentTier.value,
      affordableType: affordableType.value,
      amiTier: amiTier.value,
      transitMode: transitMode.value,
      busClass: busClass.value,
      transitLine: params.get("transitLine")?.trim().toUpperCase() || null,
      moveInMonth: moveInMonth.value,
      opens: opens.value,
      underVoucherLimit: underVoucherLimit.value,
      directLeasing: directLeasing.value,
      elevator: elevator.value,
      newDeed: newDeed.value,
      hasListings: hasListings.value,
      hasContact: hasContact.value,
    },
  };
}

function voucherColumnForBeds(beds: number | null): string {
  // 1BR is the default HUD SAFMR benchmark when beds is omitted.
  if (beds === 1 || beds === null) return "rent_1br";
  if (beds === 0) return "rent_studio";
  if (beds === 2) return "rent_2br";
  if (beds === 3) return "rent_3br";
  return "rent_4br";
}

function clusterBucketStep(zoom: number): number {
  // Each spatial bucket is 0.01° (~1 km); combine buckets at lower zooms to keep clusters coarse.
  if (zoom <= 11) return 3;
  if (zoom <= 12) return 2;
  return 1;
}

function appendAffordabilityClauses(filters: BuildingQueryFilters, clauses: string[]) {
  if (filters.affordableType === "stabilized") {
    clauses.push("b.rgb_stabilized = 1");
  } else if (filters.affordableType === "mitchell-lama") {
    clauses.push("b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.is_mitchell_lama = 1)");
  } else if (filters.affordableType === "housing-connect") {
    clauses.push(
      "b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.pathway_kind = 'open-lottery' AND ap.open_now = 1 AND (ap.lottery_end_date IS NULL OR ap.lottery_end_date >= date('now')))",
    );
  } else if (filters.affordableType === "nychdc") {
    clauses.push(
      "b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.nychdc_rerental = 1 AND (ap.open_now = 1 OR ap.waiting_list = 1))",
    );
  } else if (filters.affordableType === "nycha") {
    clauses.push("b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.is_nycha = 1)");
  } else if (filters.affordableType === "nycha-private") {
    clauses.push(
      "b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.is_nycha = 1 AND ap.nycha_privately_managed = 1)",
    );
  } else if (filters.affordableType === "production") {
    clauses.push("b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.pathway_kind = 'production')");
  }

  if (filters.amiTier) {
    const col = AMI_COLUMNS[filters.amiTier];
    clauses.push(`b.bbl IN (SELECT ap.bbl FROM affordable_pathways ap WHERE ap.${col} > 0)`);
  }
}

function appendTransitClauses(filters: BuildingQueryFilters, clauses: string[], binds: unknown[]) {
  if (!filters.transitLine && !filters.transitMode && !filters.busClass && filters.maxWalkMin === null) return;
  const subClauses = ["nt.bbl = b.bbl"];
  if (filters.transitMode) {
    subClauses.push("nt.mode = ?");
    binds.push(filters.transitMode);
  }
  if (filters.maxWalkMin !== null) {
    subClauses.push("nt.walk_minutes <= ?");
    binds.push(filters.maxWalkMin);
  }
  if (filters.transitLine) {
    subClauses.push("ts.lines_search LIKE ?");
    binds.push(`%|${filters.transitLine}|%`);
  }
  if (filters.busClass) {
    subClauses.push("ts.service_class = ?");
    binds.push(filters.busClass);
  }
  clauses.push(
    `EXISTS (SELECT 1 FROM building_nearest_transit nt JOIN transit_stops ts ON ts.stop_id = nt.stop_id WHERE ${subClauses.join(" AND ")})`,
  );
}

/**
 * The active listings that pass every filter about a home, as a query of `bbl` and `rent`. One home must pass them all:
 * a cheap studio does not make a building fit for someone who needs two bedrooms. Null when no filter is about a home,
 * so the building's own rents decide.
 */
function matchingHomesQuery(filters: BuildingQueryFilters): { sql: string; binds: unknown[] } | null {
  if (filters.beds === null && !filters.moveInMonth && !filters.opens) return null;
  const { clauses, binds } = homeClauses(filters);
  return {
    sql: `SELECT home.bbl AS bbl, l.rent AS rent
      FROM listings l JOIN buildings home ON home.bbl = COALESCE(l.billing_bbl, l.bbl)
      WHERE ${clauses.join(" AND ")}`,
    binds,
  };
}

/** What an active listing `l` in the building `home` must pass. */
function homeClauses(filters: BuildingQueryFilters): { clauses: string[]; binds: unknown[] } {
  const { beds, moveInMonth, opens, minRent, maxRent } = filters;
  const clauses = ["l.status = 'active'", "l.geo_valid = 1"];
  const binds: unknown[] = [];
  if (beds !== null) {
    clauses.push("ROUND(l.beds) = ?");
    binds.push(beds);
  }
  if (moveInMonth) {
    clauses.push("(substr(l.available_date, 1, 7) = ? OR substr(l.move_out_date, 1, 7) = ?)");
    binds.push(moveInMonth, moveInMonth);
  }
  if (opens) clauses.push(openingClause("l", opens));
  if (minRent !== null) {
    clauses.push("l.rent >= ?");
    binds.push(minRent);
  }
  if (maxRent !== null) {
    clauses.push("l.rent <= ?");
    binds.push(maxRent);
  }
  if (filters.underVoucherLimit) clauses.push(`l.rent <= ${voucherLimitSql("home", beds)}`);
  return { clauses, binds };
}

/** The federal rent limit for a building's ZIP code. */
function voucherLimitSql(building: string, beds: number | null): string {
  return `(SELECT MAX(rb.${voucherColumnForBeds(beds)}) FROM rent_benchmarks rb
    WHERE rb.source_kind = 'hud_safmr' AND rb.geo_level = 'zip' AND rb.geo_key = ${building}.zipcode)`;
}

function appendRentAndListingClauses(filters: BuildingQueryFilters, clauses: string[], binds: unknown[]) {
  const homes = matchingHomesQuery(filters);
  if (homes) {
    // The subquery runs once and names a few hundred buildings. EXISTS would read every listing for each building.
    clauses.push(`b.bbl IN (SELECT bbl FROM (${homes.sql}))`);
    binds.push(...homes.binds);
  } else {
    // Interval overlap: keep buildings whose [min, max] observed rent intersects [minRent, maxRent].
    if (filters.minRent !== null) {
      clauses.push("COALESCE(b.observed_rent_max, b.observed_rent_median) >= ?");
      binds.push(filters.minRent);
    }
    if (filters.maxRent !== null) {
      clauses.push("COALESCE(b.observed_rent_min, b.observed_rent_median) <= ?");
      binds.push(filters.maxRent);
    }
    if (filters.underVoucherLimit) {
      clauses.push(`COALESCE(b.observed_rent_min, b.observed_rent_median) <= ${voucherLimitSql("b", null)}`);
    }
  }
  if (filters.hasListings === true) clauses.push("b.active_listing_count > 0");
  if (filters.hasListings === false) clauses.push("b.active_listing_count = 0");
}

/** The count and rents of the homes that pass the filters, for each building of one page. */
async function findMatchingHomes(
  db: D1Database,
  filters: BuildingQueryFilters,
  bbls: readonly string[],
): Promise<Map<string, MatchingHomes>> {
  const homes = matchingHomesQuery(filters);
  if (!homes) return new Map();
  const rows = await db
    .prepare(
      `SELECT bbl, COUNT(*) AS count, MIN(rent) AS rent_min, MAX(rent) AS rent_max
       FROM (${homes.sql}) WHERE bbl IN (SELECT value FROM json_each(?)) GROUP BY bbl`,
    )
    .bind(...homes.binds, JSON.stringify(bbls))
    .all<{ bbl: string; count: number; rent_min: number | null; rent_max: number | null }>();
  return new Map(
    (rows.results ?? []).map((row) => [row.bbl, { count: row.count, rentMin: row.rent_min, rentMax: row.rent_max }]),
  );
}

function buildWhereClause(
  filters: BuildingQueryFilters,
  directLeasingAgentIds: readonly string[],
): { whereSql: string; binds: unknown[] } {
  const clauses: string[] = [];
  const binds: unknown[] = [];

  appendBboxClauses("b", filters.bbox, clauses, binds);
  if (filters.borough) {
    clauses.push("LOWER(b.borough) = LOWER(?)");
    binds.push(filters.borough);
  }
  if (filters.q && /^\d{10}$/.test(filters.q)) {
    clauses.push("b.bbl = ?");
    binds.push(filters.q);
  } else if (filters.q) {
    appendAddressSearch(filters.q, { addressSql: "b.address", zipSql: "b.zipcode" }, clauses, binds);
  }
  if (filters.ownerTiers.length > 0) {
    clauses.push(`b.owner_tier IN (${filters.ownerTiers.map(() => "?").join(", ")})`);
    binds.push(...filters.ownerTiers);
  }
  if (filters.agentTier) {
    clauses.push("b.agent_tier = ?");
    binds.push(filters.agentTier);
  }
  if (filters.directLeasing === true) {
    clauses.push(
      `(b.bbl IN (SELECT p.bbl FROM building_leasing_portals p)
        OR b.bbl IN (SELECT be.bbl FROM json_each(?) agent JOIN building_entities be ON be.entity_id = agent.value))`,
    );
    binds.push(JSON.stringify(directLeasingAgentIds));
  }
  if (filters.elevator === true) clauses.push("b.building_category = 'elevator'");
  if (filters.elevator === false) clauses.push("b.building_category = 'walk-up'");
  if (filters.minFloors !== null) {
    clauses.push("b.num_floors >= ?");
    binds.push(filters.minFloors);
  }
  if (filters.maxFloors !== null) {
    clauses.push("b.num_floors <= ?");
    binds.push(filters.maxFloors);
  }
  if (filters.newDeed === true) {
    clauses.push(
      "EXISTS (SELECT 1 FROM building_attributes_and_freshness af WHERE af.bbl = b.bbl AND af.new_deed_flag = 1)",
    );
  }
  if (filters.minUnits !== null) {
    clauses.push("b.units_res >= ?");
    binds.push(filters.minUnits);
  }
  if (filters.maxUnits !== null) {
    clauses.push("b.units_res <= ?");
    binds.push(filters.maxUnits);
  }
  if (filters.hasContact === true) clauses.push("b.has_direct_contact = 1");
  if (filters.hasContact === false) clauses.push("b.has_direct_contact = 0");

  appendRentAndListingClauses(filters, clauses, binds);
  appendAffordabilityClauses(filters, clauses);
  appendTransitClauses(filters, clauses, binds);

  return { whereSql: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "", binds };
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
  is_city_financed: number;
}

function mapBuildingRow(row: BuildingDbRow, matchingHomes: MatchingHomes | null): BuildingSearchItem {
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
    isCityFinanced: row.is_city_financed === 1,
    matchingHomes,
  };
}

export async function handleSearchBuildings(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const parsed = parseSearchFilters(new URL(request.url).searchParams);
  if (!parsed.ok) return badRequest(parsed.error, omitBody);

  const filters = parsed.filters;
  const directLeasingAgentIds = filters.directLeasing ? await findDirectLeasingAgentIds(db) : [];
  const { whereSql, binds } = buildWhereClause(filters, directLeasingAgentIds);

  const countRow = await db
    .prepare(
      `SELECT COUNT(*) AS total,
         SUM(b.rgb_stabilized) AS rent_stabilized,
         SUM(b.active_listing_count > 0) AS with_listings,
         SUM(b.has_direct_contact) AS with_contact,
         (SELECT MAX(fiscal_year) FROM rent_benchmarks WHERE source_kind = 'hud_safmr' AND geo_level = 'zip') AS limits_year
       FROM buildings b ${whereSql}`,
    )
    .bind(...binds)
    // SUM over no rows is NULL.
    .first<{
      total: number;
      rent_stabilized: number | null;
      with_listings: number | null;
      with_contact: number | null;
      limits_year: number | null;
    }>();
  const total = countRow?.total ?? 0;
  const summary: BuildingSearchSummary = {
    rentStabilized: countRow?.rent_stabilized ?? 0,
    withListings: countRow?.with_listings ?? 0,
    withContact: countRow?.with_contact ?? 0,
    voucherFiscalYear: filters.underVoucherLimit ? (countRow?.limits_year ?? null) : null,
  };

  if (filters.zoom !== null && filters.zoom < CLUSTER_ZOOM_THRESHOLD) {
    const bucketStep = clusterBucketStep(filters.zoom);
    const clusterWhere = whereSql
      ? `${whereSql} AND b.latitude IS NOT NULL AND b.longitude IS NOT NULL`
      : "WHERE b.latitude IS NOT NULL AND b.longitude IS NOT NULL";
    const result = await db
      .prepare(
        `SELECT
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
         ${clusterWhere}
         GROUP BY grid_lat, grid_lon
         HAVING avg_lat IS NOT NULL AND avg_lon IS NOT NULL
         ORDER BY count DESC
         LIMIT ?`,
      )
      .bind(bucketStep, bucketStep, ...binds, MAX_CLUSTERS)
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
      summary,
      limit: MAX_CLUSTERS,
      offset: 0,
      clusters,
    };
    return jsonResponse(payload, { omitBody });
  }

  const rows = await db
    .prepare(
      `SELECT
         b.bbl, b.bin, b.borough, b.address, b.zipcode, b.latitude, b.longitude,
         b.bldg_class, b.building_category, b.units_res, b.num_floors, b.year_built,
         b.is_condo, b.rgb_stabilized, b.owner_tier, b.agent_tier,
         b.observed_rent_min, b.observed_rent_median, b.observed_rent_max,
         b.active_listing_count, b.forward_dated_count, b.has_direct_contact,
         EXISTS (SELECT 1 FROM affordable_pathways ap WHERE ap.bbl = b.bbl AND ap.pathway_kind = 'production')
           AS is_city_financed
       FROM buildings b
       ${whereSql}
       ORDER BY b.active_listing_count DESC, b.units_res DESC, b.bbl ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...binds, filters.limit, filters.offset)
    .all<BuildingDbRow>();

  const found = rows.results ?? [];
  const homesByBbl = await findMatchingHomes(
    db,
    filters,
    found.map((row) => row.bbl),
  );
  const payload: BuildingSearchResponse = {
    mode: "buildings",
    total,
    summary,
    limit: filters.limit,
    offset: filters.offset,
    buildings: found.map((row) => mapBuildingRow(row, homesByBbl.get(row.bbl) ?? null)),
  };
  return jsonResponse(payload, { omitBody });
}

/** A home to rent in a building that the city knows. */
export interface ListedHome {
  listingKey: string;
  bbl: string;
  address: string | null;
  borough: string;
  unit: string | null;
  beds: number | null;
  rent: number | null;
  availableDate: string | null;
  isAvailableNow: boolean;
  /** The day it came on the market. */
  firstSeen: string;
}

const LISTED_HOME_COLUMNS = `l.listing_key, home.bbl, home.address, home.borough, l.unit, l.beds, l.rent,
  l.available_date, l.available_immediate, l.first_seen`;

function mapListedHomeRow(row: Record<string, unknown>): ListedHome {
  return {
    listingKey: String(row.listing_key),
    bbl: String(row.bbl),
    address: nullableString(row.address),
    borough: String(row.borough),
    unit: nullableString(row.unit),
    beds: nullableNumber(row.beds),
    rent: nullableNumber(row.rent),
    availableDate: nullableString(row.available_date),
    isAvailableNow: row.available_immediate === 1,
    firstSeen: String(row.first_seen),
  };
}

/** The homes, and not the buildings, that pass the filters of `/api/buildings`. Every home must pass the rent itself. */
export async function findListedHomes(
  params: URLSearchParams,
  db: D1Database,
  limit: number,
): Promise<{ ok: true; homes: ListedHome[] } | { ok: false; error: string }> {
  const parsed = parseSearchFilters(params);
  if (!parsed.ok) return parsed;
  const { filters } = parsed;
  const home = homeClauses(filters);
  const building = buildWhereClause(
    // The home answers these by itself. The building's own rents and counts may be older than its listings.
    {
      ...filters,
      beds: null,
      moveInMonth: null,
      opens: null,
      minRent: null,
      maxRent: null,
      underVoucherLimit: null,
      hasListings: null,
    },
    filters.directLeasing ? await findDirectLeasingAgentIds(db) : [],
  );
  const rows = await db
    .prepare(
      `SELECT ${LISTED_HOME_COLUMNS}
       FROM listings l JOIN buildings home ON home.bbl = COALESCE(l.billing_bbl, l.bbl)
       WHERE ${home.clauses.join(" AND ")} AND home.bbl IN (SELECT b.bbl FROM buildings b ${building.whereSql})
       ORDER BY l.first_seen DESC, l.listing_key
       LIMIT ?`,
    )
    .bind(...home.binds, ...building.binds, limit)
    .all<Record<string, unknown>>();
  return { ok: true, homes: (rows.results ?? []).map(mapListedHomeRow) };
}

export async function findHomesInBuildings(
  bbls: readonly string[],
  db: D1Database,
  limit: number,
): Promise<ListedHome[]> {
  const rows = await db
    .prepare(
      `SELECT ${LISTED_HOME_COLUMNS}
       FROM listings l JOIN buildings home ON home.bbl = COALESCE(l.billing_bbl, l.bbl)
       WHERE l.status = 'active' AND l.geo_valid = 1 AND home.bbl IN (SELECT value FROM json_each(?))
       ORDER BY l.first_seen DESC, l.listing_key
       LIMIT ?`,
    )
    .bind(JSON.stringify(bbls), limit)
    .all<Record<string, unknown>>();
  return (rows.results ?? []).map(mapListedHomeRow);
}
