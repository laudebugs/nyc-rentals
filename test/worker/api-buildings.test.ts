import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AffordableResponse,
  AreaListingsResponse,
  BuildingDetailResponse,
  BuildingSearchResponse,
  ManagerDetailResponse,
  MetaResponse,
  TransitResponse,
} from "../../src/shared/types";
import { type ApiEnv, handleApiRoute } from "../../src/worker/api-router";

function createSqliteD1Adapter(db: DatabaseSync): D1Database {
  return {
    prepare(query: string) {
      let boundValues: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          boundValues = values;
          return stmt;
        },
        async first<T = Record<string, unknown>>() {
          const row = db.prepare(query).get(...(boundValues as never[])) as T | undefined;
          return row ?? null;
        },
        async all<T = Record<string, unknown>>() {
          const results = db.prepare(query).all(...(boundValues as never[])) as T[];
          return { results, success: true, meta: {} };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
}

const SEED_SQL = `
  INSERT INTO buildings (
    bbl, bin, borough, address, zipcode, latitude, longitude, lat_bucket, lon_bucket,
    bldg_class, building_category, units_res, units_total, num_floors, year_built,
    is_condo, condo_no, rgb_stabilized, hpd_registration_id, hpd_building_id,
    owner_tier, agent_tier, observed_rent_min, observed_rent_median, observed_rent_max,
    observed_listing_count, active_listing_count, forward_dated_count, has_direct_contact, retrieved_on
  ) VALUES
    ('1010007501', '1000001', 'Manhattan', '500 W 45TH ST', '10036', 40.7615, -73.9935, 4076, -7400,
     'R4', 'elevator', 240, 245, 28, 2018, 1, '101', 1, 'REG-1', 'HPD-1',
     'large', 'institutional', 2800, 3200, 3900, 2, 2, 1, 1, '2026-12-31'),
    ('3020000010', '3000001', 'Brooklyn', '120 BEDFORD AVE', '11249', 40.7185, -73.9575, 4071, -7396,
     'C1', 'walk-up', 12, 12, 4, 1925, 0, NULL, 1, 'REG-2', 'HPD-2',
     'single-building', 'self-managed', NULL, NULL, NULL, 0, 0, 0, 0, '2026-12-31'),
    ('4030000020', '4000001', 'Queens', '45-10 21ST ST', '11101', 40.7475, -73.9475, 4074, -7395,
     'D4', 'elevator', 120, 120, 12, 1972, 0, NULL, 0, NULL, NULL,
     'large', 'institutional', NULL, NULL, NULL, 0, 0, 0, 1, '2026-12-31'),
    ('5040000099', NULL, 'Staten Island', 'UNLOCATED LOT', '10301', NULL, NULL, NULL, NULL,
     'C1', 'walk-up', 6, 6, 3, 1940, 0, NULL, 0, NULL, NULL,
     'small', 'self-managed', NULL, NULL, NULL, 0, 0, 0, 0, '2026-12-31');

  INSERT INTO entities (
    entity_id, entity_kind, display_name, entity_class, is_mortgage_servicer,
    buildings_count, units_count, portfolio_tier, business_phone, business_email,
    website, business_address, business_zip, contact_source_url, contact_source_type, retrieved_on
  ) VALUES
    ('ent_tfc', 'agent', 'TF Cornerstone Inc.', 'organization', 0, 18, 8500, 'institutional',
     '(212) 672-1000', 'tfc@tfc.com', 'https://tfc.com', '387 Park Ave S', '10016',
     'https://tfc.com/contact', 'own-website', '2026-12-31'),
    ('ent_person', 'owner', 'JANE DOE', 'person', 0, 1, 12, 'single-building',
     '(917) 555-0000', 'jane@private.test', NULL, '99 Private Home St', '11249',
     NULL, 'none', '2026-12-31'),
    ('ent_nullclass', 'agent', 'ALEX EXAMPLE', NULL, 0, 1, 12, 'small',
     '(917) 555-0001', 'alex@private.test', NULL, '100 Private Ave', '11249',
     NULL, 'none', '2026-12-31'),
    ('ent_manager', 'agent', 'Rose Associates', 'property-manager', 0, 187, 9000, 'institutional',
     '(212) 210-6666', NULL, NULL, '777 Third Ave', '10017', 'https://rose.test', 'own-website', '2026-12-31'),
    ('ent_sourced', 'agent', 'Akam Associates Inc', NULL, 0, 90, 7000, 'large',
     '(212) 986-0001', NULL, NULL, '99 Park Ave', '10016', 'https://akam.test', 'own-website', '2026-12-31');

  INSERT INTO building_entities (bbl, entity_id, role) VALUES
    ('1010007501', 'ent_tfc', 'Agent'),
    ('3020000010', 'ent_person', 'Owner'),
    ('3020000010', 'ent_nullclass', 'Agent'),
    ('4030000020', 'ent_manager', 'Agent'),
    ('4030000020', 'ent_sourced', 'Agent');

  INSERT INTO entity_violation_rates (
    entity_id, registered_buildings_count, registered_units_count,
    open_violations_total, open_violations_c, open_violations_per_100_units, computed_at
  ) VALUES ('ent_tfc', 18, 8500, 85, 10, 1.0, '2026-12-31');

  INSERT INTO building_record (
    bbl, hpd_registered, open_violations_total, open_violations_a, open_violations_b,
    open_violations_c, heat_complaints_12m, bedbug_infested_units, bedbug_filing_year,
    violations_checked_at, complaints_checked_at, bedbug_checked_at
  ) VALUES ('1010007501', 1, 3, 1, 2, 0, 1, 0, 2025, '2026-12-31', '2026-12-31', '2026-12-31');

  INSERT INTO building_leasing_portals (
    portal_id, bbl, address_raw, portal_url, portal_type, firm_name, match_confidence, retrieved_on
  ) VALUES ('prt_1', '1010007501', '500 W 45TH ST', 'https://apply.tfc.com/500w45', 'direct', 'TF Cornerstone', 'high', '2026-12-31');

  INSERT INTO entity_application_policies (
    policy_id, entity_name, aliases_json, direct_leasing, leasing_phone, leasing_email,
    leasing_url, accessibility_url, income_multiple, guarantor_policy, application_fee,
    pet_policy, required_docs_json, source_url, policy_source_url, retrieved_on
  ) VALUES
    ('pol_tfc', 'TF Cornerstone', '["TFC"]', 1, '(212) 672-1000', 'tfc@tfc.com',
     'https://apply.tfc.com', 'https://tfc.com/accessibility', '45x monthly rent',
     '75x guarantor', '$20', 'Pets allowed', '["Photo ID","Pay stubs"]',
     'https://tfc.com/contact', 'https://tfc.com/faq', '2026-12-31'),
    ('pol_broker', 'Broker Only Firm', '[]', 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     'https://example.org', NULL, '2026-12-31');

  INSERT INTO building_attributes_and_freshness (
    bbl, amenities_json, last_deed_date, deed_document_id, hpd_stale_flag,
    new_deed_flag, dps_submetered, dps_doc_url, source_url, retrieved_on
  ) VALUES
    ('1010007501', '["Elevator","Bike storage"]', '2026-09-15', 'DOC1', 0, 1, NULL, NULL,
     'https://data.cityofnewyork.us/resource/bnx9-e6tj.json', '2026-12-31');

  INSERT INTO affordable_pathways (
    pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
    is_mitchell_lama, is_housing_connect_pql, nychdc_rerental, is_nycha, nycha_privately_managed,
    extended_affordability, eli_units, vli_units, li_units, mi_units, mid_units,
    studio_units, br1_units, br2_units, br3_units, br4plus_units, total_affordable_units,
    lottery_url, lottery_end_date, open_now, waiting_list, reserved_for, source_url, retrieved_on
  ) VALUES
    ('prd_1', '3020000010', 'production', 'Bedford Affordable', '120 BEDFORD AVE', 'Brooklyn', '11249',
     0, 0, 0, 0, 0, 1, 6, 4, 2, NULL, NULL, 2, 6, 4, NULL, NULL, 12,
     NULL, NULL, 0, 0, NULL, 'https://data.cityofnewyork.us/resource/hg8x-zxpr.json', '2026-12-31'),
    ('nycha_1', '4030000020', 'nycha', 'QUEENSBRIDGE PACT', '45-10 21ST ST', 'Queens', '11101',
     0, 0, 0, 1, 1, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
     NULL, NULL, 0, 0, NULL, 'https://data.cityofnewyork.us/resource/3ub5-4rqr.json', '2026-12-31'),
    ('hdc_nobbl', NULL, 'nychdc-rerental', 'Flushing Heights', '137-39 45TH AVE, Flushing, NY 11355', 'Queens', '11355',
     0, 0, 1, 0, 0, 0, NULL, 5, 10, NULL, NULL, 2, 8, 5, NULL, NULL, 15,
     'https://www.nychdc.com/notice.pdf', NULL, 1, 0, 'Mobility Adapted', 'https://www.nychdc.com/api/re-rentals', '2026-12-31');

  INSERT INTO listings (
    listing_key, platform_id, listing_url, bbl, billing_bbl, geo_valid,
    address_raw, borough, zip, rent, beds, baths, sqft, lister_name, lister_role,
    apply_url, available_date, available_immediate, move_out_date, fees_as_stated, status, first_seen, last_seen
  ) VALUES
    ('se:101', 'streeteasy', 'https://example.org/l/101', '1010001001', '1010007501', 1,
     '500 W 45TH ST #12A', 'Manhattan', '10036', 2800, 1, 1, 680, 'TF Cornerstone', 'owner-agent',
     'https://apply.tfc.com/500w45', '2027-03-01', 0, '2027-02-28', 'No broker fee', 'active', '2026-12-20', '2026-12-31'),
    ('cl:202', 'craigslist', 'https://example.org/l/202', NULL, NULL, 1,
     'Astoria near N/W train', 'Queens', '11103', 2350, 1, 1, 620, 'Local Broker', 'broker',
     NULL, '2027-04-01', 0, '2027-03-31', '$20 application fee', 'active', '2026-12-25', '2026-12-31');

  INSERT INTO transit_stops (
    stop_id, mode, name, agency, service_class, capacity, lines_json, lines_search,
    color, latitude, longitude, lat_bucket, lon_bucket, retrieved_on
  ) VALUES
    ('subway:A25', 'subway', '42 St - Port Authority', 'MTA', NULL, NULL, '["A","C","E"]', '|A|C|E|',
     '#0039A6', 40.7573, -73.9897, 4075, -7399, '2026-12-31'),
    ('bus:M15-SBS', 'bus', 'M15 Select Bus', 'MTA Bus', 'sbs', NULL, '["M15-SBS"]', '|M15-SBS|',
     '#0078C6', 40.7610, -73.9930, 4076, -7400, '2026-12-31'),
    ('citibike:cb1', 'citibike', 'W 45 St & 10 Ave', 'Citi Bike', NULL, 42, NULL, NULL,
     '#0055B8', 40.7612, -73.9932, 4076, -7400, '2026-12-31');

  INSERT INTO building_nearest_transit (bbl, mode, stop_id, stop_name, lines_json, distance_m, walk_minutes) VALUES
    ('1010007501', 'subway', 'subway:A25', '42 St - Port Authority', '["A","C","E"]', 520, 7),
    ('1010007501', 'bus', 'bus:M15-SBS', 'M15 Select Bus', '["M15-SBS"]', 80, 1);

  INSERT INTO rent_benchmarks (
    benchmark_id, source_kind, metric_label, geo_level, geo_key, borough, fiscal_year,
    as_of_period, rent_all, rent_studio, rent_1br, rent_2br, rent_3br, rent_4br, yoy_change_pct, source_url, retrieved_on
  ) VALUES
    ('acs_bk', 'acs_rent_paid', 'ACS 2024 Median Gross Rent Paid', 'tract', '36047055500', 'Brooklyn', 2024,
     '2024-5yr', 2350, NULL, NULL, NULL, NULL, NULL, NULL, 'https://www2.census.gov/acs', '2026-12-31'),
    ('se_bk', 'streeteasy_asking', 'StreetEasy Median Asking Rent', 'borough', 'Brooklyn', 'Brooklyn', NULL,
     '2026-11', 3400, 2900, 3200, 3800, 4500, NULL, 4.1, 'https://streeteasy.com', '2026-12-31'),
    ('hud_10036', 'hud_safmr', 'HUD FY2026 ZIP Small Area FMR', 'zip', '10036', NULL, 2026,
     'FY2026', NULL, 3200, 3450, 3900, 4800, 5200, NULL, 'https://huduser.gov', '2026-12-31'),
    ('hud_11249', 'hud_safmr', 'HUD FY2026 ZIP Small Area FMR', 'zip', '11249', NULL, 2026,
     'FY2026', NULL, 3100, 3300, 3700, 4600, 5000, NULL, 'https://huduser.gov', '2026-12-31');

  INSERT INTO neighborhood_rent_trends (
    trend_id, area_name, area_type, borough, bedroom_tier, month, median_asking_rent, yoy_change_pct, source_url, retrieved_on
  ) VALUES
    ('tr_1', 'Manhattan', 'borough', 'Manhattan', 'all', '2026-10', 4300, 4.0, 'https://streeteasy.com', '2026-12-31'),
    ('tr_2', 'Manhattan', 'borough', 'Manhattan', 'all', '2026-11', 4350, 4.5, 'https://streeteasy.com', '2026-12-31'),
    ('tr_nb_1', 'Astoria', 'neighborhood', 'Queens', 'all', '2026-11', 2600, 3.8, 'https://streeteasy.com', '2026-12-31');

  INSERT INTO borough_rent_seasonality (
    borough, bedroom_tier, low_season_start_month, low_season_end_month, low_season_months_json, sample_years, computed_on
  ) VALUES ('Manhattan', 'all', 11, 2, '[11,12,1,2]', 15, '2026-12-31');

  INSERT INTO data_sources (source_id, name, source_url, record_count, retrieved_on) VALUES
    ('pluto-geo', 'NYC PLUTO', 'https://data.cityofnewyork.us/resource/64uk-42ks', 4, '2026-12-31');
`;

const PLACEHOLDER_OWNERS_MIGRATION = "migrations/0007_placeholder_owners.sql";

function seedFixtureDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const migration of [
    "migrations/0001_initial.sql",
    "migrations/0002_enrichment_tables.sql",
    "migrations/0003_transit_and_benchmarks.sql",
    "migrations/0004_building_record.sql",
    "migrations/0005_affordable_facts.sql",
    "migrations/0006_building_census_tract.sql",
    PLACEHOLDER_OWNERS_MIGRATION,
  ]) {
    db.exec(readFileSync(resolve(process.cwd(), migration), "utf8"));
  }
  db.exec(SEED_SQL);
  return db;
}

describe("D1 REST API endpoints (/api/*)", () => {
  let sqlite: DatabaseSync;
  let env: ApiEnv;

  beforeAll(() => {
    sqlite = seedFixtureDatabase();
    env = { DB: createSqliteD1Adapter(sqlite) };
  });

  afterAll(() => {
    sqlite.close();
  });

  async function fetchJson<T>(path: string, method = "GET"): Promise<{ status: number; data: T }> {
    const res = await handleApiRoute(new Request(`https://nyc-rentals.laudebugs.me${path}`, { method }), env);
    if (!res) throw new Error(`Expected API response for ${path}`);
    return { status: res.status, data: (await res.json()) as T };
  }

  it("returns 400 for invalid bbox, minRent > maxRent, invalid ownerTier, and malformed URL encoding", async () => {
    expect((await fetchJson<{ error: string }>("/api/buildings?bbox=1,2,3")).status).toBe(400);
    expect((await fetchJson<{ error: string }>("/api/buildings?minRent=4000&maxRent=2000")).status).toBe(400);
    expect((await fetchJson<{ error: string }>("/api/buildings?ownerTier=bogus")).status).toBe(400);
    expect((await fetchJson<{ error: string }>("/api/buildings/%E0%A4%A")).status).toBe(400);
  });

  it("returns grid clusters at zoom = 11 without crashing on null-coordinate rows", async () => {
    const { status, data } = await fetchJson<BuildingSearchResponse>("/api/buildings?zoom=11");
    expect(status).toBe(200);
    expect(data.mode).toBe("clusters");
    if (data.mode === "clusters") {
      expect(data.clusters.length).toBeGreaterThan(0);
    }
  });

  it("filters buildings by directLeasing, underVoucherLimit, elevator, floors, newDeed, busClass, and transitLine", async () => {
    const { status, data } = await fetchJson<BuildingSearchResponse>(
      "/api/buildings?directLeasing=true&underVoucherLimit=true&elevator=true&minFloors=20&maxFloors=35&newDeed=true&busClass=sbs&maxWalkMin=5&ownerTier=large&agentTier=institutional&zoom=15",
    );
    expect(status).toBe(200);
    expect(data.mode).toBe("buildings");
    if (data.mode === "buildings") {
      expect(data.buildings.map((b) => b.bbl)).toEqual(["1010007501"]);
    }
    expect(data.summary.voucherFiscalYear).toBe(2026);

    const byLine = await fetchJson<BuildingSearchResponse>("/api/buildings?transitLine=C&maxWalkMin=10&zoom=15");
    if (byLine.data.mode === "buildings") {
      expect(byLine.data.buildings.map((b) => b.bbl)).toEqual(["1010007501"]);
    }

    const byNychaPrivate = await fetchJson<BuildingSearchResponse>(
      "/api/buildings?affordableType=nycha-private&zoom=15",
    );
    if (byNychaPrivate.data.mode === "buildings") {
      expect(byNychaPrivate.data.buildings.map((b) => b.bbl)).toEqual(["4030000020"]);
    }

    const byAmi = await fetchJson<BuildingSearchResponse>("/api/buildings?amiTier=eli&zoom=15");
    if (byAmi.data.mode === "buildings") {
      expect(byAmi.data.buildings.map((b) => b.bbl)).toEqual(["3020000010"]);
    }
  });

  it("returns condo billingBbl listings, hpdBuildingId, listerMatchesAgent, policy, rentHistory, and lowSeason", async () => {
    const { status, data } = await fetchJson<BuildingDetailResponse>("/api/buildings/1010007501");
    expect(status).toBe(200);
    expect(data.building.bin).toBe("1000001");
    expect(data.building.hpdBuildingId).toBe("HPD-1");
    expect(data.building.numFloors).toBe(28);
    expect(data.listings).toHaveLength(1);
    expect(data.listings[0]?.listerMatchesAgent).toBe(true);
    expect(data.listings[0]?.feesAsStated).toBe("No broker fee");
    expect(data.applicationPolicy?.slug).toBe("tf-cornerstone");
    expect(data.leasingPortals).toHaveLength(1);
    expect(data.freshness?.newDeedFlag).toBe(true);
    expect(data.benchmarks.hudZipSafmr?.fiscalYear).toBe(2026);
    expect(data.rentHistory.map((p) => p.month)).toEqual(["2026-10", "2026-11"]);
    expect(data.lowSeason?.startMonth).toBe(11);
  });

  it("returns benchmarks and redacts contacts for both person and NULL entity_class on off-market buildings", async () => {
    const { status, data } = await fetchJson<BuildingDetailResponse>("/api/buildings/3020000010");
    expect(status).toBe(200);
    expect(data.listings).toEqual([]);
    expect(data.observedRent).toBeNull();
    expect(data.benchmarks.streetEasyAsking?.metricLabel).toContain("Asking Rent");
    expect(data.benchmarks.hudZipSafmr?.geoKey).toBe("11249");
    expect(data.entities).toHaveLength(2);
    for (const entity of data.entities) {
      expect(entity.businessAddress).toBeNull();
      expect(entity.businessPhone).toBeNull();
      expect(entity.businessEmail).toBeNull();
      expect(entity.contactSourceType).toBe("none");
    }
  });

  it("shows the contacts of a property manager, and of a firm whose contact has a source", async () => {
    const { data } = await fetchJson<BuildingDetailResponse>("/api/buildings/4030000020");
    const phones = data.entities.map(({ displayName, businessPhone }) => [displayName, businessPhone]);
    expect(phones).toEqual([
      ["Rose Associates", "(212) 210-6666"],
      ["Akam Associates Inc", "(212) 986-0001"],
    ]);
  });

  it("gives the rent paid in the building's own census tract", async () => {
    sqlite.exec("UPDATE buildings SET census_tract = '36047055500' WHERE bbl = '3020000010'");
    const { data } = await fetchJson<BuildingDetailResponse>("/api/buildings/3020000010");
    expect(data.benchmarks.acsRentPaid).toMatchObject({ geoLevel: "tract", geoKey: "36047055500", rentAll: 2350 });
  });

  it.each([
    ["the building has no tract", null],
    ["the survey has no row for its tract", "36047000100"],
    ["the survey withholds the figure of its tract", "36047000200"],
  ])("gives no rent paid when %s", async (_reason, tract) => {
    sqlite.exec(`
      INSERT OR REPLACE INTO rent_benchmarks (benchmark_id, source_kind, metric_label, geo_level, geo_key, borough, fiscal_year, rent_all, retrieved_on)
        VALUES ('acs_withheld', 'acs_rent_paid', 'ACS 2024 Median Gross Rent Paid', 'tract', '36047000200', 'Brooklyn', 2024, NULL, '2026-12-31');`);
    sqlite.prepare("UPDATE buildings SET census_tract = ? WHERE bbl = '3020000010'").run(tract);
    const { data } = await fetchJson<BuildingDetailResponse>("/api/buildings/3020000010");
    expect(data.benchmarks.acsRentPaid).toBeNull();
  });

  it("cleans up the placeholder owners that an earlier import loaded as large landlords", async () => {
    sqlite.exec(`
      INSERT INTO entities (entity_id, entity_kind, display_name, entity_class, buildings_count, portfolio_tier, retrieved_on)
        VALUES ('owner:UNAVAILABLE OWNER', 'owner', 'UNAVAILABLE OWNER', 'person', 5259, 'large', '2026-12-31');
      INSERT INTO building_entities (bbl, entity_id, role) VALUES ('4030000020', 'owner:UNAVAILABLE OWNER', 'owner');`);
    sqlite.exec(readFileSync(resolve(process.cwd(), PLACEHOLDER_OWNERS_MIGRATION), "utf8"));

    const { data } = await fetchJson<BuildingDetailResponse>("/api/buildings/4030000020");
    expect(data.building.ownerTier).toBe("unknown");
    expect(data.entities.map(({ displayName }) => displayName)).toEqual(["Rose Associates", "Akam Associates Inc"]);
    const { data: realLandlord } = await fetchJson<BuildingDetailResponse>("/api/buildings/1010007501");
    expect(realLandlord.building.ownerTier).toBe("large");
  });

  it("returns 404 for unknown BBL and unknown manager slug", async () => {
    expect((await fetchJson("/api/buildings/9999999999")).status).toBe(404);
    expect((await fetchJson("/api/managers/unknown-firm")).status).toBe(404);
  });

  it("returns only direct-leasing managers on /api/managers and portfolio buildings on /api/managers/:slug", async () => {
    type ManagerList = { total: number; managers: Array<{ slug: string; buildingsCount: number }> };
    const list = await fetchJson<ManagerList>("/api/managers");
    // Its leasing page and "TF Cornerstone Inc." in city records name the same building.
    expect(list.data.managers[0]?.buildingsCount).toBe(1);
    expect(list.status).toBe(200);
    expect(list.data.managers.map((m) => m.slug)).toEqual(["tf-cornerstone"]);

    const detail = await fetchJson<ManagerDetailResponse>("/api/managers/tf-cornerstone");
    expect(detail.status).toBe(200);
    expect(detail.data.manager.accessibilityUrl).toBe("https://tfc.com/accessibility");
    expect(detail.data.buildings.map((b) => b.bbl)).toEqual(["1010007501"]);
  });

  it("finds a direct-leasing firm's buildings under the spelling of city records", async () => {
    // Without its own leasing page, the building is known only by its agent, "TF Cornerstone Inc."
    sqlite.exec("UPDATE building_leasing_portals SET bbl = '9999999999' WHERE bbl = '1010007501'");
    const { data } = await fetchJson<BuildingSearchResponse>("/api/buildings?directLeasing=true");
    sqlite.exec("UPDATE building_leasing_portals SET bbl = '1010007501' WHERE bbl = '9999999999'");
    expect(data.mode === "buildings" && data.buildings.map((b) => b.bbl)).toEqual(["1010007501"]);
  });

  it("returns only open lotteries/re-rentals (including null BBL) on /api/affordable and excludes HPD production", async () => {
    const { status, data } = await fetchJson<AffordableResponse>("/api/affordable?adaptedOnly=true&borough=Queens");
    expect(status).toBe(200);
    expect(data.opportunities).toHaveLength(1);
    expect(data.opportunities[0]?.bbl).toBeNull();
    expect(data.opportunities[0]?.pathwayKind).toBe("nychdc-rerental");
    expect(data.opportunities[0]?.addressRaw).toContain("137-39 45TH AVE");
  });

  it("reads several owner sizes from one ownerTier, and counts what the header shows", async () => {
    const { data } = await fetchJson<BuildingSearchResponse>("/api/buildings?ownerTier=single-building,small&zoom=15");
    if (data.mode !== "buildings") throw new Error("Expected buildings at zoom 15");
    expect(data.buildings.map((building) => building.bbl).sort()).toEqual(["3020000010", "5040000099"]);
    expect(data.summary).toEqual({ rentStabilized: 1, withListings: 0, withContact: 0, voucherFiscalYear: null });
  });

  it("counts zero, not null, when no building passes", async () => {
    const { data } = await fetchJson<BuildingSearchResponse>("/api/buildings?minFloors=900");
    expect(data.total).toBe(0);
    expect(data.summary).toEqual({ rentStabilized: 0, withListings: 0, withContact: 0, voucherFiscalYear: null });
  });

  it("puts each home in one opening window, counted from today", async () => {
    const addListing = sqlite.prepare(
      `INSERT INTO listings (listing_key, platform_id, listing_url, address_raw, available_date, available_immediate,
         first_seen, last_seen)
       VALUES (?, 'test', 'https://example.org', 'window test', date('now', ?), ?, '2026-12-31', '2026-12-31')`,
    );
    addListing.run("open-already", "-10 days", 0);
    addListing.run("in-two-weeks", "+14 days", 0);
    addListing.run("in-two-months", "+2 months", 0);
    addListing.run("in-five-months", "+5 months", 0);
    addListing.run("in-a-year", "+12 months", 0);
    addListing.run("said-to-be-open", null, 1);
    addListing.run("no-date", null, 0);
    const keysFor = async (opens: string) => {
      const { data } = await fetchJson<AreaListingsResponse>(`/api/listings/area?q=window%20test&opens=${opens}`);
      return data.listings.map((listing) => listing.listingKey).sort();
    };
    expect(await keysFor("now")).toEqual(["open-already", "said-to-be-open"]);
    expect(await keysFor("soon")).toEqual(["in-two-weeks", "open-already", "said-to-be-open"]);
    expect(await keysFor("1-3")).toEqual(["in-two-months"]);
    expect(await keysFor("3-6")).toEqual(["in-five-months"]);
    expect((await fetchJson("/api/listings/area?opens=later")).status).toBe(400);
    sqlite.exec("DELETE FROM listings WHERE platform_id = 'test'");
  });

  it("gives an affordable building the rents and sizes of its notice, and the point of its building", async () => {
    sqlite.exec(`INSERT INTO affordable_pathways (pathway_id, bbl, pathway_kind, project_name, borough, open_now,
        rent_min, rent_max, bed_sizes, min_age, adapted_for, retrieved_on)
      VALUES ('hdc_facts', '3020000010', 'nychdc-rerental', 'Facts House', 'Brooklyn', 1,
        1077, 1782, '|0|1|', 62, 'mobility', '2026-12-31')`);
    const { data } = await fetchJson<AffordableResponse>("/api/affordable?beds=1&adaptedOnly=true&borough=Brooklyn");
    expect(data.opportunities).toHaveLength(1);
    expect(data.opportunities[0]).toMatchObject({
      rentMin: 1077,
      rentMax: 1782,
      bedSizes: [0, 1],
      minAge: 62,
      adaptedFor: "mobility",
      latitude: 40.7185,
    });
    expect((await fetchJson<AffordableResponse>("/api/affordable?beds=3&borough=Brooklyn")).data.total).toBe(0);
    sqlite.exec("DELETE FROM affordable_pathways WHERE pathway_id = 'hdc_facts'");
  });

  it("keeps a building whose income limits hold the household's income, edges included", async () => {
    sqlite.exec(`INSERT INTO affordable_pathways (pathway_id, pathway_kind, project_name, borough, open_now,
        income_min, income_max, retrieved_on)
      VALUES ('hdc_limits', 'nychdc-rerental', 'Limits House', 'Brooklyn', 1, 40000, 90000, '2026-12-31')`);
    const totalFor = async (income: number) =>
      (await fetchJson<AffordableResponse>(`/api/affordable?borough=Brooklyn&income=${income}`)).data.total;
    expect([await totalFor(39_999), await totalFor(40_000), await totalFor(90_001)]).toEqual([0, 1, 0]);
    sqlite.exec("DELETE FROM affordable_pathways WHERE pathway_id = 'hdc_limits'");
  });

  it("returns unmatched area listings filtered by neighborhood and moveInMonth on /api/listings/area", async () => {
    const area = await fetchJson<AreaListingsResponse>(
      "/api/listings/area?borough=Queens&neighborhood=Astoria&moveInMonth=2027-04",
    );
    expect(area.status).toBe(200);
    expect(area.data.listings.map((l) => l.listingKey)).toEqual(["cl:202"]);
  });

  it("returns transit stops with total count, bus service_class, and Citi Bike capacity on /api/transit", async () => {
    const transit = await fetchJson<TransitResponse>("/api/transit?mode=citibike");
    expect(transit.status).toBe(200);
    expect(transit.data.total).toBe(1);
    expect(transit.data.stops[0]?.capacity).toBe(42);
  });

  it("returns data provenance, borough and neighborhood YoY trends, and low seasons on /api/meta", async () => {
    const meta = await fetchJson<MetaResponse>("/api/meta");
    expect(meta.status).toBe(200);
    expect(meta.data.sources[0]?.sourceId).toBe("pluto-geo");
    expect(meta.data.boroughRentTrends[0]?.yoyChangePct).toBe(4.5);
    expect(meta.data.neighborhoodRentTrends[0]?.areaName).toBe("Astoria");
    expect(meta.data.lowSeasons[0]?.borough).toBe("Manhattan");
  });

  it("asks one home to pass the size, rent and voucher filters together", async () => {
    // A cheap studio beside a dear two-bedroom home, in a ZIP code whose two-bedroom limit is $3,900.
    const addHome = sqlite.prepare(
      `INSERT INTO listings (listing_key, platform_id, listing_url, billing_bbl, geo_valid, rent, beds, status,
         first_seen, last_seen)
       VALUES (?, 'test', 'https://example.org', '1010007501', 1, ?, ?, 'active', '2026-12-31', '2026-12-31')`,
    );
    addHome.run("cheap-studio", 2900, 0);
    addHome.run("dear-two-bed", 5700, 2);
    const find = async (query: string) => {
      const { data } = await fetchJson<BuildingSearchResponse>(`/api/buildings?${query}`);
      if (data.mode !== "buildings") throw new Error("Expected buildings");
      return data.buildings.map(({ bbl, matchingHomes }) => ({ bbl, matchingHomes }));
    };
    expect(await find("beds=2&underVoucherLimit=true")).toEqual([]);
    expect(await find("beds=2&maxRent=3500")).toEqual([]);
    expect(await find("beds=2")).toEqual([
      { bbl: "1010007501", matchingHomes: { count: 1, rentMin: 5700, rentMax: 5700 } },
    ]);
    expect(await find("beds=0&underVoucherLimit=true")).toHaveLength(1);
    sqlite.exec("DELETE FROM listings WHERE platform_id = 'test'");
  });

  it("takes a long address and wildcard characters as plain words", async () => {
    const longAddress = encodeURIComponent(
      "500 West 45th Street, New York, NY 10036, United States of America, floor 12",
    );
    for (const path of ["/api/buildings", "/api/listings/area"]) {
      expect((await fetchJson(`${path}?q=${longAddress}`)).status).toBe(200);
      expect((await fetchJson<{ total: number }>(`${path}?q=%25`)).data.total).toBe(0);
    }
  });
});
