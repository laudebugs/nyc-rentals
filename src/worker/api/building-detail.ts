import type {
  AffordableOpportunityItem,
  ApplicationPolicyItem,
  BuildingDetailResponse,
  BuildingEntityItem,
  BuildingListingItem,
  BuildingRecordSummary,
  LowSeasonWindow,
  NearestTransitItem,
  RentBenchmarkItem,
} from "../../shared/types";
import {
  badRequest,
  jsonResponse,
  normalizeCompareName,
  notFound,
  parseJsonStringArray,
  slugifyManagerName,
} from "./http";

const BBL_RE = /^\d{10}$/;

function mapBenchmark(row: Record<string, unknown> | null): RentBenchmarkItem | null {
  if (!row) return null;
  return {
    sourceKind: String(row.source_kind),
    metricLabel: String(row.metric_label),
    geoLevel: String(row.geo_level),
    geoKey: String(row.geo_key),
    fiscalYear: row.fiscal_year == null ? null : Number(row.fiscal_year),
    asOfPeriod: row.as_of_period == null ? null : String(row.as_of_period),
    rentAll: row.rent_all == null ? null : Number(row.rent_all),
    rentStudio: row.rent_studio == null ? null : Number(row.rent_studio),
    rent1br: row.rent_1br == null ? null : Number(row.rent_1br),
    rent2br: row.rent_2br == null ? null : Number(row.rent_2br),
    rent3br: row.rent_3br == null ? null : Number(row.rent_3br),
    rent4br: row.rent_4br == null ? null : Number(row.rent_4br),
    yoyChangePct: row.yoy_change_pct == null ? null : Number(row.yoy_change_pct),
    sourceUrl: row.source_url == null ? null : String(row.source_url),
    retrievedOn: String(row.retrieved_on),
  };
}

export function mapAffordablePathwayRow(row: Record<string, unknown>): AffordableOpportunityItem {
  return {
    pathwayId: String(row.pathway_id),
    bbl: row.bbl == null ? null : String(row.bbl),
    pathwayKind: String(row.pathway_kind),
    projectName: row.project_name == null ? null : String(row.project_name),
    addressRaw: row.address_raw == null ? null : String(row.address_raw),
    borough: row.borough == null ? null : String(row.borough),
    zip: row.zip == null ? null : String(row.zip),
    isMitchellLama: Number(row.is_mitchell_lama) === 1,
    isHousingConnectPql: Number(row.is_housing_connect_pql) === 1,
    nychdcRerental: Number(row.nychdc_rerental) === 1,
    isNycha: Number(row.is_nycha) === 1,
    nychaPrivatelyManaged: Number(row.nycha_privately_managed) === 1,
    extendedAffordability: Number(row.extended_affordability) === 1,
    amiUnits: {
      eli: row.eli_units == null ? null : Number(row.eli_units),
      vli: row.vli_units == null ? null : Number(row.vli_units),
      li: row.li_units == null ? null : Number(row.li_units),
      mi: row.mi_units == null ? null : Number(row.mi_units),
      mid: row.mid_units == null ? null : Number(row.mid_units),
    },
    bedroomUnits: {
      studio: row.studio_units == null ? null : Number(row.studio_units),
      br1: row.br1_units == null ? null : Number(row.br1_units),
      br2: row.br2_units == null ? null : Number(row.br2_units),
      br3: row.br3_units == null ? null : Number(row.br3_units),
      br4plus: row.br4plus_units == null ? null : Number(row.br4plus_units),
    },
    totalAffordableUnits: row.total_affordable_units == null ? null : Number(row.total_affordable_units),
    lotteryUrl: row.lottery_url == null ? null : String(row.lottery_url),
    lotteryEndDate: row.lottery_end_date == null ? null : String(row.lottery_end_date),
    openNow: Number(row.open_now) === 1,
    waitingList: Number(row.waiting_list) === 1,
    incomeMin: row.income_min == null ? null : Number(row.income_min),
    incomeMax: row.income_max == null ? null : Number(row.income_max),
    reservedFor: row.reserved_for == null ? null : String(row.reserved_for),
    applyEmail: row.apply_email == null ? null : String(row.apply_email),
    applyPhone: row.apply_phone == null ? null : String(row.apply_phone),
    noticeMonth: row.notice_month == null ? null : String(row.notice_month),
    noticePdfUrl: row.notice_pdf_url == null ? null : String(row.notice_pdf_url),
    sourceUrl: row.source_url == null ? null : String(row.source_url),
  };
}

export function mapApplicationPolicyRow(row: Record<string, unknown>): ApplicationPolicyItem {
  const entityName = String(row.entity_name);
  return {
    slug: slugifyManagerName(entityName),
    entityName,
    directLeasing: Number(row.direct_leasing) === 1,
    leasingPhone: row.leasing_phone == null ? null : String(row.leasing_phone),
    leasingEmail: row.leasing_email == null ? null : String(row.leasing_email),
    leasingUrl: row.leasing_url == null ? null : String(row.leasing_url),
    accessibilityUrl: row.accessibility_url == null ? null : String(row.accessibility_url),
    incomeMultiple: row.income_multiple == null ? null : String(row.income_multiple),
    guarantorPolicy: row.guarantor_policy == null ? null : String(row.guarantor_policy),
    applicationFee: row.application_fee == null ? null : String(row.application_fee),
    petPolicy: row.pet_policy == null ? null : String(row.pet_policy),
    requiredDocs: parseJsonStringArray(row.required_docs_json as string | null),
    sourceUrl: String(row.source_url),
    policySourceUrl: row.policy_source_url == null ? null : String(row.policy_source_url),
  };
}

function mapEntities(rows: Record<string, unknown>[]): BuildingEntityItem[] {
  return rows.map((row) => {
    // Defense-in-depth: never expose a home address for an individual owner/person entity.
    const isIndividual = String(row.entity_class ?? "").toLowerCase() === "individual";
    return {
      entityId: String(row.entity_id),
      role: String(row.role),
      entityKind: String(row.entity_kind),
      displayName: String(row.display_name),
      entityClass: row.entity_class == null ? null : String(row.entity_class),
      isMortgageServicer: Number(row.is_mortgage_servicer) === 1,
      buildingsCount: Number(row.buildings_count ?? 0),
      unitsCount: Number(row.units_count ?? 0),
      portfolioTier: String(row.portfolio_tier ?? "unknown"),
      businessPhone: isIndividual ? null : (row.business_phone as string | null),
      businessEmail: isIndividual ? null : (row.business_email as string | null),
      website: isIndividual ? null : (row.website as string | null),
      contactPageUrl: isIndividual ? null : (row.contact_page_url as string | null),
      applyUrl: isIndividual ? null : (row.apply_url as string | null),
      businessAddress: isIndividual ? null : (row.business_address as string | null),
      businessZip: isIndividual ? null : (row.business_zip as string | null),
      contactSourceUrl: isIndividual ? null : (row.contact_source_url as string | null),
      contactSourceType: isIndividual ? "none" : String(row.contact_source_type ?? "none"),
      openViolationsPer100Units:
        row.open_violations_per_100_units == null ? null : Number(row.open_violations_per_100_units),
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
    const names = [String(policy.entity_name), ...parseJsonStringArray(policy.aliases_json as string | null)];
    if (names.some((name) => candidateNames.has(normalizeCompareName(name)))) {
      return mapApplicationPolicyRow(policy);
    }
  }
  return null;
}

export async function handleBuildingDetail(bbl: string, db: D1Database, omitBody = false): Promise<Response> {
  if (!BBL_RE.test(bbl)) {
    return badRequest("Invalid BBL: expected a 10-digit NYC Borough-Block-Lot identifier");
  }

  const building = await db.prepare("SELECT * FROM buildings WHERE bbl = ?").bind(bbl).first<Record<string, unknown>>();
  if (!building) {
    return notFound("Building not found", { bbl });
  }

  const borough = String(building.borough);
  const zipcode = building.zipcode == null ? null : String(building.zipcode);

  const [
    entityRows,
    recordRow,
    portalRows,
    policyRows,
    affordableRows,
    freshnessRow,
    listingRows,
    transitRows,
    acsRow,
    seRow,
    hudRow,
    trendRows,
    seasonRow,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT be.role, e.*, evr.open_violations_per_100_units
         FROM building_entities be
         JOIN entities e ON e.entity_id = be.entity_id
         LEFT JOIN entity_violation_rates evr ON evr.entity_id = e.entity_id
         WHERE be.bbl = ?`,
      )
      .bind(bbl)
      .all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM building_record WHERE bbl = ?").bind(bbl).first<Record<string, unknown>>(),
    db.prepare("SELECT * FROM building_leasing_portals WHERE bbl = ?").bind(bbl).all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM entity_application_policies").all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM affordable_pathways WHERE bbl = ?").bind(bbl).all<Record<string, unknown>>(),
    db
      .prepare("SELECT * FROM building_attributes_and_freshness WHERE bbl = ?")
      .bind(bbl)
      .first<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT * FROM listings
         WHERE COALESCE(billing_bbl, bbl) = ? AND geo_valid = 1
         ORDER BY status ASC, rent ASC`,
      )
      .bind(bbl)
      .all<Record<string, unknown>>(),
    db
      .prepare("SELECT * FROM building_nearest_transit WHERE bbl = ? ORDER BY walk_minutes ASC")
      .bind(bbl)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT * FROM rent_benchmarks
         WHERE source_kind = 'acs_rent_paid' AND LOWER(borough) = LOWER(?) AND rent_all IS NOT NULL
         ORDER BY fiscal_year DESC LIMIT 1`,
      )
      .bind(borough)
      .first<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT * FROM rent_benchmarks
         WHERE source_kind = 'streeteasy_asking' AND geo_level = 'borough' AND LOWER(geo_key) = LOWER(?)
         ORDER BY as_of_period DESC LIMIT 1`,
      )
      .bind(borough)
      .first<Record<string, unknown>>(),
    zipcode
      ? db
          .prepare(
            `SELECT * FROM rent_benchmarks
             WHERE source_kind = 'hud_safmr' AND geo_key = ?
             ORDER BY fiscal_year DESC LIMIT 1`,
          )
          .bind(zipcode)
          .first<Record<string, unknown>>()
      : Promise.resolve(null),
    db
      .prepare(
        `SELECT month, median_asking_rent, yoy_change_pct
         FROM neighborhood_rent_trends
         WHERE area_type = 'borough' AND LOWER(borough) = LOWER(?) AND bedroom_tier = 'all'
         ORDER BY month DESC LIMIT 36`,
      )
      .bind(borough)
      .all<Record<string, unknown>>(),
    db
      .prepare("SELECT * FROM borough_rent_seasonality WHERE LOWER(borough) = LOWER(?)")
      .bind(borough)
      .first<Record<string, unknown>>(),
  ]);

  const entities = mapEntities(entityRows.results ?? []);
  const agentNames = new Set(
    entities
      .filter((e) => e.role.toLowerCase() === "agent" || e.entityKind === "agent")
      .map((e) => normalizeCompareName(e.displayName))
      .filter(Boolean),
  );

  const leasingPortals = (portalRows.results ?? []).map((row) => ({
    portalUrl: String(row.portal_url),
    portalType: row.portal_type == null ? null : String(row.portal_type),
    firmName: row.firm_name == null ? null : String(row.firm_name),
    matchConfidence: row.match_confidence == null ? null : String(row.match_confidence),
  }));

  const applicationPolicy = matchApplicationPolicy(
    policyRows.results ?? [],
    entities,
    leasingPortals.map((p) => p.firmName ?? ""),
  );

  const listings: BuildingListingItem[] = (listingRows.results ?? []).map((row) => {
    const listerName = row.lister_name == null ? null : String(row.lister_name);
    const normalizedLister = normalizeCompareName(listerName);
    return {
      listingKey: String(row.listing_key),
      platformId: String(row.platform_id),
      listingUrl: String(row.listing_url),
      unit: row.unit == null ? null : String(row.unit),
      rent: row.rent == null ? null : Number(row.rent),
      beds: row.beds == null ? null : Number(row.beds),
      baths: row.baths == null ? null : Number(row.baths),
      sqft: row.sqft == null ? null : Number(row.sqft),
      listerName,
      listerContact: row.lister_contact == null ? null : String(row.lister_contact),
      listerRole: String(row.lister_role ?? "unknown"),
      listerMatchesAgent: Boolean(normalizedLister && agentNames.has(normalizedLister)),
      applyUrl: row.apply_url == null ? null : String(row.apply_url),
      availableDate: row.available_date == null ? null : String(row.available_date),
      availableImmediate: Number(row.available_immediate) === 1,
      moveOutDate: row.move_out_date == null ? null : String(row.move_out_date),
      feesAsStated: row.fees_as_stated == null ? null : String(row.fees_as_stated),
      availabilityTier: String(row.availability_tier ?? "claimed"),
      status: String(row.status ?? "active"),
    };
  });

  const record: BuildingRecordSummary | null = recordRow
    ? {
        hpdRegistered: Number(recordRow.hpd_registered) === 1,
        openViolationsTotal: recordRow.open_violations_total == null ? null : Number(recordRow.open_violations_total),
        openViolationsA: recordRow.open_violations_a == null ? null : Number(recordRow.open_violations_a),
        openViolationsB: recordRow.open_violations_b == null ? null : Number(recordRow.open_violations_b),
        openViolationsC: recordRow.open_violations_c == null ? null : Number(recordRow.open_violations_c),
        heatComplaints12m: recordRow.heat_complaints_12m == null ? null : Number(recordRow.heat_complaints_12m),
        bedbugInfestedUnits: recordRow.bedbug_infested_units == null ? null : Number(recordRow.bedbug_infested_units),
        bedbugFilingYear: recordRow.bedbug_filing_year == null ? null : Number(recordRow.bedbug_filing_year),
        violationsCheckedAt: recordRow.violations_checked_at == null ? null : String(recordRow.violations_checked_at),
        complaintsCheckedAt: recordRow.complaints_checked_at == null ? null : String(recordRow.complaints_checked_at),
        bedbugCheckedAt: recordRow.bedbug_checked_at == null ? null : String(recordRow.bedbug_checked_at),
      }
    : null;

  const nearestTransit: NearestTransitItem[] = (transitRows.results ?? []).map((row) => ({
    mode: String(row.mode),
    stopId: String(row.stop_id),
    stopName: String(row.stop_name),
    lines: parseJsonStringArray(row.lines_json as string | null),
    distanceM: Number(row.distance_m),
    walkMinutes: Number(row.walk_minutes),
  }));

  const lowSeason: LowSeasonWindow | null = seasonRow
    ? {
        borough: String(seasonRow.borough),
        startMonth: Number(seasonRow.low_season_start_month),
        endMonth: Number(seasonRow.low_season_end_month),
        months: parseJsonStringArray(seasonRow.low_season_months_json as string | null).map(Number),
        sampleYears: Number(seasonRow.sample_years),
      }
    : null;

  const observedCount = Number(building.observed_listing_count ?? 0);
  const payload: BuildingDetailResponse = {
    building: {
      bbl: String(building.bbl),
      bin: building.bin == null ? null : String(building.bin),
      borough,
      address: building.address == null ? null : String(building.address),
      zipcode,
      latitude: building.latitude == null ? null : Number(building.latitude),
      longitude: building.longitude == null ? null : Number(building.longitude),
      bldgClass: building.bldg_class == null ? null : String(building.bldg_class),
      buildingCategory: String(building.building_category ?? "unknown"),
      unitsRes: Number(building.units_res ?? 0),
      numFloors: building.num_floors == null ? null : Number(building.num_floors),
      yearBuilt: building.year_built == null ? null : Number(building.year_built),
      isCondo: Number(building.is_condo) === 1,
      condoNo: building.condo_no == null ? null : String(building.condo_no),
      rgbStabilized: Number(building.rgb_stabilized) === 1,
      ownerNameRaw: building.owner_name_raw == null ? null : String(building.owner_name_raw),
      ownerTier: String(building.owner_tier ?? "unknown"),
      agentTier: String(building.agent_tier ?? "self-managed"),
      observedRentMin: building.observed_rent_min == null ? null : Number(building.observed_rent_min),
      observedRentMedian: building.observed_rent_median == null ? null : Number(building.observed_rent_median),
      observedRentMax: building.observed_rent_max == null ? null : Number(building.observed_rent_max),
      activeListingCount: Number(building.active_listing_count ?? 0),
      forwardDatedCount: Number(building.forward_dated_count ?? 0),
      hasDirectContact: Number(building.has_direct_contact) === 1,
      hpdLastRegistrationDate:
        building.hpd_last_registration_date == null ? null : String(building.hpd_last_registration_date),
      hpdRegistrationEndDate:
        building.hpd_registration_end_date == null ? null : String(building.hpd_registration_end_date),
      isMortgageServicer: entities.some((e) => e.isMortgageServicer),
    },
    observedRent:
      observedCount > 0 || building.observed_rent_median != null
        ? {
            min: building.observed_rent_min == null ? null : Number(building.observed_rent_min),
            median: building.observed_rent_median == null ? null : Number(building.observed_rent_median),
            max: building.observed_rent_max == null ? null : Number(building.observed_rent_max),
            listingCount: observedCount,
          }
        : null,
    record,
    entities,
    leasingPortals,
    applicationPolicy,
    affordablePathways: (affordableRows.results ?? []).map(mapAffordablePathwayRow),
    freshness: freshnessRow
      ? {
          amenities: parseJsonStringArray(freshnessRow.amenities_json as string | null),
          lastDeedDate: freshnessRow.last_deed_date == null ? null : String(freshnessRow.last_deed_date),
          hpdStaleFlag: Number(freshnessRow.hpd_stale_flag) === 1,
          newDeedFlag: Number(freshnessRow.new_deed_flag) === 1,
          dpsSubmetered: freshnessRow.dps_submetered == null ? null : Number(freshnessRow.dps_submetered) === 1,
          dpsDocUrl: freshnessRow.dps_doc_url == null ? null : String(freshnessRow.dps_doc_url),
        }
      : null,
    listings,
    nearestTransit,
    benchmarks: {
      acsRentPaid: mapBenchmark(acsRow),
      streetEasyAsking: mapBenchmark(seRow),
      hudZipSafmr: mapBenchmark(hudRow),
    },
    rentHistory: (trendRows.results ?? [])
      .map((row) => ({
        month: String(row.month),
        medianAskingRent: row.median_asking_rent == null ? null : Number(row.median_asking_rent),
        yoyChangePct: row.yoy_change_pct == null ? null : Number(row.yoy_change_pct),
      }))
      .reverse(),
    lowSeason,
  };

  return jsonResponse(payload, { omitBody });
}
