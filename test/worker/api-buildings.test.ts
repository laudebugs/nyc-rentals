import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AffordableResponse,
  AreaListingsResponse,
  BuildingDetailResponse,
  BuildingSearchResponse,
  ManagerDetailResponse,
  ManagerSummary,
  MetaResponse,
  TransitResponse,
} from "../../src/shared/types";
import { type ApiEnv, handleApiRoute } from "../../src/worker/api-router";
import { PLACEHOLDER_OWNERS_MIGRATION, seedFixtureDatabase } from "./fixture";
import { createSqliteD1Adapter } from "./sqlite-d1";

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

  it("leaves out a home that is no longer for rent", async () => {
    sqlite.exec(
      `INSERT INTO listings (listing_key, platform_id, listing_url, billing_bbl, geo_valid, rent, status, first_seen, last_seen)
       VALUES ('test:gone', 'test', 'https://example.org/gone', '1010007501', 1, 1000, 'inactive', '2026-12-01', '2026-12-02')`,
    );
    const { data } = await fetchJson<BuildingDetailResponse>("/api/buildings/1010007501");
    expect(data.listings.map(({ listingKey }) => listingKey)).toEqual(["se:101"]);
    sqlite.exec("DELETE FROM listings WHERE platform_id = 'test'");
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
    type ManagerList = { total: number; managers: ManagerSummary[] };
    const list = await fetchJson<ManagerList>("/api/managers");
    // Its leasing page and "TF Cornerstone Inc." in city records name the same building.
    expect(list.data.managers[0]?.buildingsCount).toBe(1);
    expect(list.data.managers[0]?.boroughs).toEqual([{ borough: "Manhattan", buildings: 1, homes: 240 }]);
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

  it("puts the building that fits a household first, and drops the one where no single home does", async () => {
    const home = (beds: number, sizeMin: number, incomeMin: number, incomeMax: number) => ({
      beds: [beds],
      amiPercent: 60,
      rentMin: 1800,
      rentMax: 1800,
      households: [{ sizeMin, sizeMax: sizeMin, incomeMin, incomeMax }],
    });
    const addBuilding = sqlite.prepare(`INSERT INTO affordable_pathways
        (pathway_id, pathway_kind, project_name, borough, open_now, homes_json, bed_sizes, retrieved_on)
      VALUES (?, 'nychdc-rerental', ?, 'Brooklyn', 1, ?, '|1|', '2026-12-31')`);
    addBuilding.run("hdc_a", "A, limits not read", null);
    addBuilding.run("hdc_b", "B, fits", JSON.stringify([home(1, 2, 65_418, 81_420)]));
    // The size passes in one home and the income in the other.
    addBuilding.run(
      "hdc_c",
      "C, no single home",
      JSON.stringify([home(1, 2, 90_000, 99_000), home(1, 1, 50_000, 71_280)]),
    );

    const { data } = await fetchJson<AffordableResponse>("/api/affordable?borough=Brooklyn&household=2&income=70000");
    expect(data.opportunities.map(({ projectName }) => projectName)).toEqual(["B, fits", "A, limits not read"]);
    expect(data.total).toBe(2);
    expect((await fetchJson("/api/affordable?household=9")).status).toBe(400);
    sqlite.exec("DELETE FROM affordable_pathways WHERE pathway_id IN ('hdc_a', 'hdc_b', 'hdc_c')");
  });

  it("finds a building by its city re-rental only while homes or a waiting list are open", async () => {
    sqlite.exec(`INSERT INTO affordable_pathways (pathway_id, bbl, pathway_kind, nychdc_rerental, retrieved_on)
      VALUES ('hdc_building', '3020000010', 'nychdc-rerental', 1, '2026-12-31')`);
    const buildingsWhile = async (openNow: 0 | 1, waitingList: 0 | 1) => {
      sqlite.exec(`UPDATE affordable_pathways SET open_now = ${openNow}, waiting_list = ${waitingList}
        WHERE pathway_id = 'hdc_building'`);
      const { data } = await fetchJson<BuildingSearchResponse>("/api/buildings?affordableType=nychdc&zoom=15");
      if (data.mode !== "buildings") throw new Error("Expected buildings at zoom 15");
      return data.buildings.map((building) => building.bbl);
    };

    expect(await buildingsWhile(1, 0)).toEqual(["3020000010"]);
    expect(await buildingsWhile(0, 1)).toEqual(["3020000010"]);
    expect(await buildingsWhile(0, 0)).toEqual([]);
    sqlite.exec("DELETE FROM affordable_pathways WHERE pathway_id = 'hdc_building'");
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
