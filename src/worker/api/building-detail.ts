import type {
  ApplicationPolicyItem,
  BuildingDetailResponse,
  BuildingEntityItem,
  BuildingListingItem,
  BuildingRecordSummary,
  BuildingSignals,
  NearestTransitItem,
  RentBenchmarkItem,
} from "../../shared/types";
import { badRequest, jsonResponse, notFound, parseJsonStringArray } from "./http";
import {
  mapAffordablePathwayRow,
  mapApplicationPolicyRow,
  mapLowSeasonRow,
  normalizeCompareName,
  nullableNumber,
  nullableString,
} from "./query-helpers";

const BBL_RE = /^\d{10}$/;
/** The classes that the agent research gives to firms. `person` is the only other one, and most firms have none (null). */
const FIRM_ENTITY_CLASSES = new Set([
  "organization",
  "company",
  "government",
  "property-manager",
  "mortgage-default-servicing",
  "other",
]);

function mapBenchmark(row: Record<string, unknown> | null): RentBenchmarkItem | null {
  if (!row) return null;
  return {
    sourceKind: String(row.source_kind),
    metricLabel: String(row.metric_label),
    geoLevel: String(row.geo_level),
    geoKey: String(row.geo_key),
    fiscalYear: nullableNumber(row.fiscal_year),
    asOfPeriod: nullableString(row.as_of_period),
    rentAll: nullableNumber(row.rent_all),
    rentStudio: nullableNumber(row.rent_studio),
    rent1br: nullableNumber(row.rent_1br),
    rent2br: nullableNumber(row.rent_2br),
    rent3br: nullableNumber(row.rent_3br),
    rent4br: nullableNumber(row.rent_4br),
    yoyChangePct: nullableNumber(row.yoy_change_pct),
    sourceUrl: nullableString(row.source_url),
    retrievedOn: String(row.retrieved_on),
  };
}

/**
 * Only a firm's contacts leave the API. The ingest gives no class to most firms, and it keeps a published contact
 * only for a name that is not a person's. Without either, the address on file may be someone's home.
 */
function isKnownFirm({ entity_class: entityClass, contact_source_type: contactSource }: Record<string, unknown>) {
  const hasPublishedContact = contactSource !== "none";
  if (entityClass === null) return hasPublishedContact;
  return FIRM_ENTITY_CLASSES.has(String(entityClass).trim().toLowerCase());
}

function mapEntities(rows: Record<string, unknown>[]): BuildingEntityItem[] {
  return rows.map((row) => {
    const redactContacts = !isKnownFirm(row);
    return {
      entityId: String(row.entity_id),
      role: String(row.role).toLowerCase(),
      entityKind: String(row.entity_kind),
      displayName: String(row.display_name),
      entityClass: nullableString(row.entity_class),
      isMortgageServicer: Number(row.is_mortgage_servicer) === 1,
      buildingsCount: Number(row.buildings_count ?? 0),
      unitsCount: Number(row.units_count ?? 0),
      portfolioTier: String(row.portfolio_tier ?? "unknown"),
      businessPhone: redactContacts ? null : nullableString(row.business_phone),
      businessEmail: redactContacts ? null : nullableString(row.business_email),
      website: redactContacts ? null : nullableString(row.website),
      contactPageUrl: redactContacts ? null : nullableString(row.contact_page_url),
      applyUrl: redactContacts ? null : nullableString(row.apply_url),
      businessAddress: redactContacts ? null : nullableString(row.business_address),
      businessZip: redactContacts ? null : nullableString(row.business_zip),
      contactSourceUrl: redactContacts ? null : nullableString(row.contact_source_url),
      contactSourceType: redactContacts ? "none" : String(row.contact_source_type ?? "none"),
      openViolationsPer100Units: nullableNumber(row.open_violations_per_100_units),
    };
  });
}

function matchApplicationPolicy(
  policies: Record<string, unknown>[],
  entities: BuildingEntityItem[],
  portalFirms: string[],
): ApplicationPolicyItem | null {
  const candidateNames = new Set(
    [...entities.map((e) => e.displayName), ...portalFirms].map(normalizeCompareName).filter(Boolean),
  );
  if (candidateNames.size === 0) return null;

  for (const policy of policies) {
    const names = [String(policy.entity_name), ...parseJsonStringArray(nullableString(policy.aliases_json))];
    if (names.some((name) => candidateNames.has(normalizeCompareName(name)))) {
      return mapApplicationPolicyRow(policy);
    }
  }
  return null;
}

function mapBuildingRecord(row: Record<string, unknown> | null): BuildingRecordSummary | null {
  if (!row) return null;
  return {
    hpdRegistered: Number(row.hpd_registered) === 1,
    openViolationsTotal: nullableNumber(row.open_violations_total),
    openViolationsA: nullableNumber(row.open_violations_a),
    openViolationsB: nullableNumber(row.open_violations_b),
    openViolationsC: nullableNumber(row.open_violations_c),
    heatComplaints12m: nullableNumber(row.heat_complaints_12m),
    bedbugInfestedUnits: nullableNumber(row.bedbug_infested_units),
    bedbugFilingYear: nullableNumber(row.bedbug_filing_year),
    violationsCheckedAt: nullableString(row.violations_checked_at),
    complaintsCheckedAt: nullableString(row.complaints_checked_at),
    bedbugCheckedAt: nullableString(row.bedbug_checked_at),
  };
}

function mapBuildingListings(rows: Record<string, unknown>[], entities: BuildingEntityItem[]): BuildingListingItem[] {
  const agentNames = new Set(
    entities
      .filter((e) => e.role === "agent" || e.entityKind === "agent")
      .map((e) => normalizeCompareName(e.displayName))
      .filter(Boolean),
  );
  return rows.map((row) => {
    const listerName = nullableString(row.lister_name);
    const normalizedLister = normalizeCompareName(listerName);
    return {
      listingKey: String(row.listing_key),
      platformId: String(row.platform_id),
      listingUrl: String(row.listing_url),
      unit: nullableString(row.unit),
      rent: nullableNumber(row.rent),
      beds: nullableNumber(row.beds),
      baths: nullableNumber(row.baths),
      sqft: nullableNumber(row.sqft),
      listerName,
      listerContact: nullableString(row.lister_contact),
      addressRaw: nullableString(row.address_raw),
      listerRole: String(row.lister_role ?? "unknown"),
      listerMatchesAgent: Boolean(normalizedLister && agentNames.has(normalizedLister)),
      applyUrl: nullableString(row.apply_url),
      availableDate: nullableString(row.available_date),
      availableImmediate: Number(row.available_immediate) === 1,
      moveOutDate: nullableString(row.move_out_date),
      feesAsStated: nullableString(row.fees_as_stated),
      availabilityTier: String(row.availability_tier ?? "claimed"),
      status: String(row.status ?? "active"),
    };
  });
}

/**
 * The row comes from `data_sources`, so it is null only before the first run of the pipeline. A building without a row
 * in `building_signals` has NULL counts here, which mean 0.
 */
function mapBuildingSignals(row: Record<string, unknown> | null): BuildingSignals | null {
  if (!row) return null;
  return {
    courtCases24m: Number(row.court_cases_24m ?? 0),
    courtCasesOpen: Number(row.court_cases_open ?? 0),
    renovationJobs12m: Number(row.renovation_jobs_12m ?? 0),
    evictions24m: Number(row.evictions_24m ?? 0),
    checkedAt: String(row.checked_at),
  };
}

interface BuildingPlace {
  borough: string;
  zipcode: string | null;
  censusTract: string | null;
}

async function fetchBuildingDetailRows(db: D1Database, bbl: string, { borough, zipcode, censusTract }: BuildingPlace) {
  const entitiesQuery = db
    .prepare(
      `SELECT be.role, e.*, evr.open_violations_per_100_units
       FROM building_entities be
       JOIN entities e ON e.entity_id = be.entity_id
       LEFT JOIN entity_violation_rates evr ON evr.entity_id = e.entity_id
       WHERE be.bbl = ?`,
    )
    .bind(bbl)
    .all<Record<string, unknown>>();
  const recordQuery = db
    .prepare("SELECT * FROM building_record WHERE bbl = ?")
    .bind(bbl)
    .first<Record<string, unknown>>();
  const signalsQuery = db
    .prepare(
      `SELECT source.retrieved_on AS checked_at, signals.*
       FROM data_sources source
       LEFT JOIN building_signals signals ON signals.bbl = ?
       WHERE source.source_id = 'pipeline:building-signals'`,
    )
    .bind(bbl)
    .first<Record<string, unknown>>();
  const portalsQuery = db
    .prepare("SELECT * FROM building_leasing_portals WHERE bbl = ?")
    .bind(bbl)
    .all<Record<string, unknown>>();
  const policiesQuery = db.prepare("SELECT * FROM entity_application_policies").all<Record<string, unknown>>();
  const affordableQuery = db
    .prepare("SELECT * FROM affordable_pathways WHERE bbl = ?")
    .bind(bbl)
    .all<Record<string, unknown>>();
  const freshnessQuery = db
    .prepare("SELECT * FROM building_attributes_and_freshness WHERE bbl = ?")
    .bind(bbl)
    .first<Record<string, unknown>>();
  const listingsQuery = db
    .prepare(
      "SELECT * FROM listings WHERE COALESCE(billing_bbl, bbl) = ? AND geo_valid = 1 AND status = 'active' ORDER BY rent ASC",
    )
    .bind(bbl)
    .all<Record<string, unknown>>();
  const transitQuery = db
    .prepare("SELECT * FROM building_nearest_transit WHERE bbl = ? ORDER BY walk_minutes ASC")
    .bind(bbl)
    .all<Record<string, unknown>>();
  // Only the building's own tract counts, because another tract's rent would mislead. rent_all is NULL where the
  // survey withholds a figure.
  const acsQuery = censusTract
    ? db
        .prepare(
          "SELECT * FROM rent_benchmarks WHERE source_kind = 'acs_rent_paid' AND geo_level = 'tract' AND geo_key = ? AND rent_all IS NOT NULL ORDER BY fiscal_year DESC LIMIT 1",
        )
        .bind(censusTract)
        .first<Record<string, unknown>>()
    : Promise.resolve(null);
  const seQuery = db
    .prepare(
      "SELECT * FROM rent_benchmarks WHERE source_kind = 'streeteasy_asking' AND geo_level = 'borough' AND LOWER(geo_key) = LOWER(?) ORDER BY as_of_period DESC LIMIT 1",
    )
    .bind(borough)
    .first<Record<string, unknown>>();
  const hudQuery = zipcode
    ? db
        .prepare(
          "SELECT * FROM rent_benchmarks WHERE source_kind = 'hud_safmr' AND geo_key = ? ORDER BY fiscal_year DESC LIMIT 1",
        )
        .bind(zipcode)
        .first<Record<string, unknown>>()
    : Promise.resolve(null);
  const trendsQuery = db
    .prepare(
      "SELECT month, median_asking_rent, yoy_change_pct FROM neighborhood_rent_trends WHERE area_type = 'borough' AND LOWER(borough) = LOWER(?) AND bedroom_tier = 'all' ORDER BY month DESC LIMIT 240",
    )
    .bind(borough)
    .all<Record<string, unknown>>();
  const seasonQuery = db
    .prepare("SELECT * FROM borough_rent_seasonality WHERE LOWER(borough) = LOWER(?)")
    .bind(borough)
    .first<Record<string, unknown>>();

  return {
    entityRows: await entitiesQuery,
    recordRow: await recordQuery,
    signalsRow: await signalsQuery,
    portalRows: await portalsQuery,
    policyRows: await policiesQuery,
    affordableRows: await affordableQuery,
    freshnessRow: await freshnessQuery,
    listingRows: await listingsQuery,
    transitRows: await transitQuery,
    acsRow: await acsQuery,
    seRow: await seQuery,
    hudRow: await hudQuery,
    trendRows: await trendsQuery,
    seasonRow: await seasonQuery,
  };
}

export async function handleBuildingDetail(bbl: string, db: D1Database, omitBody = false): Promise<Response> {
  if (!BBL_RE.test(bbl)) {
    return badRequest("Invalid BBL: expected a 10-digit NYC Borough-Block-Lot identifier", omitBody);
  }
  const building = await db.prepare("SELECT * FROM buildings WHERE bbl = ?").bind(bbl).first<Record<string, unknown>>();
  if (!building) {
    return notFound("Building not found", { bbl }, omitBody);
  }

  const borough = String(building.borough);
  const zipcode = nullableString(building.zipcode);
  const censusTract = nullableString(building.census_tract);
  const rows = await fetchBuildingDetailRows(db, bbl, { borough, zipcode, censusTract });

  const entities = mapEntities(rows.entityRows.results ?? []);
  const leasingPortals = (rows.portalRows.results ?? []).map((row) => ({
    portalUrl: String(row.portal_url),
    portalType: nullableString(row.portal_type),
    firmName: nullableString(row.firm_name),
    matchConfidence: nullableString(row.match_confidence),
  }));
  const nearestTransit: NearestTransitItem[] = (rows.transitRows.results ?? []).map((row) => ({
    mode: String(row.mode),
    stopId: String(row.stop_id),
    stopName: String(row.stop_name),
    lines: parseJsonStringArray(nullableString(row.lines_json)),
    distanceM: Number(row.distance_m),
    walkMinutes: Number(row.walk_minutes),
  }));
  const observedCount = Number(building.observed_listing_count ?? 0);

  const payload: BuildingDetailResponse = {
    building: {
      bbl: String(building.bbl),
      bin: nullableString(building.bin),
      borough,
      address: nullableString(building.address),
      zipcode,
      latitude: nullableNumber(building.latitude),
      longitude: nullableNumber(building.longitude),
      bldgClass: nullableString(building.bldg_class),
      buildingCategory: String(building.building_category ?? "unknown"),
      unitsRes: Number(building.units_res ?? 0),
      numFloors: nullableNumber(building.num_floors),
      yearBuilt: nullableNumber(building.year_built),
      isCondo: Number(building.is_condo) === 1,
      condoNo: nullableString(building.condo_no),
      rgbStabilized: Number(building.rgb_stabilized) === 1,
      ownerNameRaw: nullableString(building.owner_name_raw),
      ownerTier: String(building.owner_tier ?? "unknown"),
      agentTier: String(building.agent_tier ?? "self-managed"),
      observedRentMin: nullableNumber(building.observed_rent_min),
      observedRentMedian: nullableNumber(building.observed_rent_median),
      observedRentMax: nullableNumber(building.observed_rent_max),
      activeListingCount: Number(building.active_listing_count ?? 0),
      forwardDatedCount: Number(building.forward_dated_count ?? 0),
      hasDirectContact: Number(building.has_direct_contact) === 1,
      hpdBuildingId: nullableString(building.hpd_building_id),
      hpdRegistrationId: nullableString(building.hpd_registration_id),
      hpdLastRegistrationDate: nullableString(building.hpd_last_registration_date),
      hpdRegistrationEndDate: nullableString(building.hpd_registration_end_date),
      isMortgageServicer: entities.some((e) => e.isMortgageServicer),
    },
    observedRent:
      observedCount > 0 || building.observed_rent_median != null
        ? {
            min: nullableNumber(building.observed_rent_min),
            median: nullableNumber(building.observed_rent_median),
            max: nullableNumber(building.observed_rent_max),
            listingCount: observedCount,
          }
        : null,
    record: mapBuildingRecord(rows.recordRow),
    signals: mapBuildingSignals(rows.signalsRow),
    entities,
    leasingPortals,
    applicationPolicy: matchApplicationPolicy(
      rows.policyRows.results ?? [],
      entities,
      leasingPortals.map((p) => p.firmName ?? ""),
    ),
    affordablePathways: (rows.affordableRows.results ?? []).map((row) =>
      mapAffordablePathwayRow({ ...row, latitude: building.latitude, longitude: building.longitude }),
    ),
    freshness: rows.freshnessRow
      ? {
          amenities: parseJsonStringArray(nullableString(rows.freshnessRow.amenities_json)),
          lastDeedDate: nullableString(rows.freshnessRow.last_deed_date),
          hpdStaleFlag: Number(rows.freshnessRow.hpd_stale_flag) === 1,
          newDeedFlag: Number(rows.freshnessRow.new_deed_flag) === 1,
          dpsSubmetered:
            rows.freshnessRow.dps_submetered == null ? null : Number(rows.freshnessRow.dps_submetered) === 1,
          dpsDocUrl: nullableString(rows.freshnessRow.dps_doc_url),
        }
      : null,
    listings: mapBuildingListings(rows.listingRows.results ?? [], entities),
    nearestTransit,
    benchmarks: {
      acsRentPaid: mapBenchmark(rows.acsRow),
      streetEasyAsking: mapBenchmark(rows.seRow),
      hudZipSafmr: mapBenchmark(rows.hudRow),
    },
    rentHistory: (rows.trendRows.results ?? [])
      .map((row) => ({
        month: String(row.month),
        medianAskingRent: nullableNumber(row.median_asking_rent),
        yoyChangePct: nullableNumber(row.yoy_change_pct),
      }))
      .reverse(),
    lowSeason: rows.seasonRow ? mapLowSeasonRow(rows.seasonRow) : null,
  };

  return jsonResponse(payload, { omitBody });
}
