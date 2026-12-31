const BOROUGH_LABELS = {
  MN: "Manhattan",
  BK: "Brooklyn",
  QN: "Queens",
  BX: "Bronx",
  SI: "Staten Island",
  MANHATTAN: "Manhattan",
  "NEW YORK": "Manhattan",
  "NEW YORK COUNTY": "Manhattan",
  BROOKLYN: "Brooklyn",
  KINGS: "Brooklyn",
  "KINGS COUNTY": "Brooklyn",
  QUEENS: "Queens",
  "QUEENS COUNTY": "Queens",
  BRONX: "Bronx",
  "BRONX COUNTY": "Bronx",
  "THE BRONX": "Bronx",
  "STATEN ISLAND": "Staten Island",
  RICHMOND: "Staten Island",
  "RICHMOND COUNTY": "Staten Island",
};

export const MIN_RESIDENTIAL_UNITS = 3;
const SPATIAL_BUCKET_SCALE = 100;

export function toSpatialBucket(coord) {
  if (coord === null || coord === undefined || coord === "") return null;
  const num = Number(coord);
  return Number.isFinite(num) ? Math.floor(num * SPATIAL_BUCKET_SCALE) : null;
}

export function parseOptionalNumber(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

export function normalizeBorough(raw) {
  if (!raw) return "Unknown";
  const trimmed = String(raw).trim();
  return BOROUGH_LABELS[trimmed.toUpperCase()] ?? trimmed;
}

/**
 * Decodes NYC PLUTO `bldgClass` into an elevator/walk-up category.
 * Elevator: D* or R4. Walk-up: C*, R2, or S* (at most six homes above a shop).
 * Every other class (such as RM, RR, or missing) maps to `unknown`.
 */
export function decodeBuildingCategory(bldgClass) {
  const code = String(bldgClass ?? "")
    .trim()
    .toUpperCase();
  if (!code) return "unknown";
  if (code.startsWith("D") || code === "R4") return "elevator";
  if (code.startsWith("C") || code === "R2" || code.startsWith("S")) return "walk-up";
  return "unknown";
}

/**
 * Merges one `building-universe.jsonl` row with its `pluto-geo.jsonl` record.
 * Returns null for lots with fewer than 3 residential units (out of v1 apartment scope).
 */
export function buildBuildingRow(universeRow, geoRow, retrievedOn = "2026-12-31") {
  const unitsRes = Number(universeRow.unitsRes ?? geoRow?.unitsres ?? 0);
  if (!Number.isFinite(unitsRes) || unitsRes < 3) {
    return null;
  }

  const latitude = parseOptionalNumber(geoRow?.latitude);
  const longitude = parseOptionalNumber(geoRow?.longitude);
  const reg = universeRow.hpdRegistration ?? null;
  const bldgClass = String(geoRow?.bldgclass ?? universeRow.bldgClass ?? "").trim() || null;

  return {
    bbl: String(universeRow.bbl),
    bin: universeRow.bin ? String(universeRow.bin) : null,
    borough: normalizeBorough(universeRow.borough),
    address: universeRow.address ? String(universeRow.address).trim() : null,
    zipcode: universeRow.zipcode ? String(universeRow.zipcode).trim() : null,
    latitude,
    longitude,
    lat_bucket: toSpatialBucket(latitude),
    lon_bucket: toSpatialBucket(longitude),
    cd: geoRow?.cd ? String(geoRow.cd) : null,
    nta: geoRow?.nta ? String(geoRow.nta) : null,
    bldg_class: bldgClass,
    building_category: decodeBuildingCategory(bldgClass),
    units_res: Math.round(unitsRes),
    units_total: Math.round(Number(universeRow.unitsTotal ?? unitsRes)),
    num_floors: parseOptionalNumber(geoRow?.numfloors),
    year_built: parseOptionalNumber(geoRow?.yearbuilt ?? universeRow.yearBuilt),
    is_condo: universeRow.isCondo ? 1 : 0,
    condo_no: universeRow.condoNo ?? geoRow?.condono ?? null,
    rgb_stabilized: universeRow.rgbStabilized ? 1 : 0,
    hpd_registration_id: reg?.registrationId ? String(reg.registrationId) : null,
    hpd_building_id: reg?.buildingId ? String(reg.buildingId) : null,
    hpd_last_registration_date: reg?.lastRegistrationDate ?? null,
    hpd_registration_end_date: reg?.registrationEndDate ?? null,
    owner_name_raw: universeRow.ownerName ? String(universeRow.ownerName).trim() : null,
    owner_tier: "unknown",
    agent_tier: "self-managed",
    observed_rent_min: null,
    observed_rent_median: null,
    observed_rent_max: null,
    observed_listing_count: 0,
    active_listing_count: 0,
    forward_dated_count: 0,
    has_direct_contact: 0,
    retrieved_on: universeRow.retrievedOn ?? retrievedOn,
  };
}
