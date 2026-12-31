import { describe, expect, it } from "vitest";
import {
  computeFreshnessRow,
  transformAffordableManager,
  transformAffordableRow,
  transformDirectLandlord,
  transformLeasingPortal,
  transformNychaRows,
  transformNychdcRerental,
} from "../../scripts/ingest/ingest_enrichment.mjs";
import { buildBuildingRow, decodeBuildingCategory, normalizeBorough } from "../../scripts/ingest/pluto_geo.mjs";
import {
  assertAllowedSourceUrl,
  extractPreloadedJson,
  isForbiddenSourceUrl,
  normalizeAddressForMatch,
  parseDescriptionSections,
  parseNoticeText,
  runRecipeFixture,
  runRecipeLive,
  validateRecipe,
} from "../../scripts/recipes/run-recipe.mjs";

describe("run-recipe offline fixture replay and live pagination", () => {
  it("parses all 27 unique NYCHDC re-rental buildings across pages 1 to 3 with 0 network calls", () => {
    const result = runRecipeFixture("nychdc-rerentals");
    expect(result.pagesRead).toBe(3);
    expect(result.pageCount).toBe(3);
    expect(result.items).toHaveLength(27);
    const ids = new Set(result.items.map((item) => item.platformListingId));
    expect(ids.size).toBe(27);
  });

  it("paginates live requests with injected fetch and sleep without real delays", async () => {
    const seenUrls = [];
    const sleepCalls = [];
    const pages = {
      1: {
        pagination: { "page-count": 2, "total-results": 2 },
        json: [{ nid: "101", title: "Page One", borough: "The Bronx", address: "100 Main St, Bronx, NY 10451" }],
      },
      2: {
        pagination: { "page-count": 2, "total-results": 2 },
        json: [{ nid: "102", title: "Page Two", borough: "Queens", address: "137-39 45TH AVE, Flushing, NY 11355" }],
      },
    };
    const result = await runRecipeLive("nychdc-rerentals", {
      fetchImpl: async (url) => {
        seenUrls.push(url);
        const page = Number(new URL(url).searchParams.get("current-page"));
        return { ok: true, status: 200, json: async () => pages[page] };
      },
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
    });
    expect(seenUrls).toHaveLength(2);
    expect(sleepCalls).toEqual([500]);
    expect(result.items.map((item) => item.platformListingId)).toEqual(["101", "102"]);
  });

  it("preserves Queens hyphenated house numbers intact for PAD BBL matching", () => {
    expect(normalizeAddressForMatch("137-39 45TH AVENUE, FLUSHING, NY 11355")).toBe(
      "137-39 45TH AVENUE, FLUSHING, NY 11355",
    );
    expect(normalizeAddressForMatch("137-39 45TH AVENUE - BUILDING B")).toBe("137-39 45TH AVENUE");
  });

  it("sorts description lines by content even when fees and amenities appear in swapped order", () => {
    const swappedHtml =
      "<p>No application fee • No broker’s fee • Pet FREE building<br />Transit: Trains M, L<br />Elevator, Laundry Room, Bike storage</p>";
    const parsed = parseDescriptionSections(swappedHtml);
    expect(parsed.amenities).toContain("Elevator");
    expect(parsed.amenities).toContain("Laundry Room");
    expect(parsed.feesAsStated).toContain("No application fee");
    expect(parsed.feesAsStated).not.toContain("Elevator");
    expect(parsed.transit).toBe("Trains M, L");
  });

  it("marks notice headed Replenish Waiting List as waiting_list = 1 and open_now = 0", () => {
    const parsed = parseNoticeText(
      "NOTICE TO REPLENISH WAITING LIST\nIncome Range: $52,000 - $98,500\nEmail: leasing@example.org\nPhone: (212) 555-0199\nDecember 2026",
    );
    expect(parsed.waiting_list).toBe(1);
    expect(parsed.open_now).toBe(0);
    expect(parsed.income_min).toBe(52000);
    expect(parsed.income_max).toBe(98500);
    expect(parsed.apply_email).toBe("leasing@example.org");
    expect(parsed.apply_phone).toBe("(212) 555-0199");
    expect(parsed.notice_month).toBe("December 2026");
  });

  it("sets reserved_for when a notice only offers homes adapted for a disability", () => {
    const parsed = parseNoticeText(
      "AVAILABLE APARTMENTS\nOnly available apartments are adapted for Mobility and Vision/Hearing disabilities.\nQualifying income: $48,000 - $89,000",
    );
    expect(parsed.open_now).toBe(1);
    expect(parsed.waiting_list).toBe(0);
    expect(parsed.reserved_for).toBe("Mobility and Vision/Hearing");
  });

  it("sets reserved_for for mobility-only notices", () => {
    const parsed = parseNoticeText(
      "RE-RENTAL NOTICE\nReserved exclusively for households requiring Mobility Adapted units.",
    );
    expect(parsed.reserved_for).toBe("Mobility Adapted");
  });
});

describe("forbidden source guard", () => {
  it.each([
    "https://leadiq.com/c/greystar/email-format",
    "https://www.getprospect.com/business-directory/two-trees",
    "https://www.hireroger.com/lead-lists/property-management/new-york",
    "https://www.thebluebook.com/iProView/1547164/greystar/",
  ])("rejects forbidden data-broker URL: %s", (url) => {
    expect(isForbiddenSourceUrl(url)).toBe(true);
    expect(() => assertAllowedSourceUrl(url)).toThrow(/Forbidden data-broker source URL/);
  });

  it("allows official NYC.gov and operator websites without false substring matches", () => {
    expect(isForbiddenSourceUrl("https://www.nychdc.com/api/re-rentals")).toBe(false);
    expect(isForbiddenSourceUrl("https://tfc.com/application-faq")).toBe(false);
    expect(isForbiddenSourceUrl("https://example.org/docs/leadiq.com-policy")).toBe(false);
  });

  it("rejects recipes pointing to forbidden origins", () => {
    expect(() =>
      validateRecipe({
        schemaVersion: "1.0.0",
        id: "bad-recipe",
        origin: "https://leadiq.com",
        execution: { endpoint: "https://leadiq.com/api" },
        responseMap: { itemsPath: "items" },
      }),
    ).toThrow(/Forbidden data-broker source URL/);
  });

  it("rejects direct-landlord records citing forbidden sources or missing sourceUrl", () => {
    expect(() =>
      transformDirectLandlord({
        entityName: "Acme Management",
        sourceUrl: "https://getprospect.com/company/acme",
      }),
    ).toThrow(/Forbidden data-broker source URL/);

    expect(() =>
      transformDirectLandlord({
        entityName: "Acme Management",
        leasingPhone: "(212) 555-0100",
        sourceUrl: "",
      }),
    ).toThrow(/Missing required sourceUrl/);
  });
});

describe("building_category and borough normalization", () => {
  it("decodes D* and R4 as elevator, C*/R2/S* as walk-up, and RM/RR/empty as unknown", () => {
    expect(decodeBuildingCategory("D4")).toBe("elevator");
    expect(decodeBuildingCategory("R4")).toBe("elevator");
    expect(decodeBuildingCategory("C1")).toBe("walk-up");
    expect(decodeBuildingCategory("R2")).toBe("walk-up");
    expect(decodeBuildingCategory("S9")).toBe("walk-up");
    expect(decodeBuildingCategory("RM")).toBe("unknown");
    expect(decodeBuildingCategory("RR")).toBe("unknown");
    expect(decodeBuildingCategory("")).toBe("unknown");
    expect(decodeBuildingCategory(null)).toBe("unknown");
  });

  it("normalizes uppercase borough names and The Bronx consistently", () => {
    expect(normalizeBorough("MANHATTAN")).toBe("Manhattan");
    expect(normalizeBorough("BROOKLYN")).toBe("Brooklyn");
    expect(normalizeBorough("The Bronx")).toBe("Bronx");
    expect(normalizeBorough("THE BRONX")).toBe("Bronx");
  });

  it("sets building_category on merged PLUTO building rows", () => {
    const row = buildBuildingRow({ bbl: "1000050010", borough: "MN", unitsRes: 20 }, { bldgclass: "RM" });
    expect(row?.building_category).toBe("unknown");
  });
});

describe("affordable pathways, NYCHA, and ACRIS freshness", () => {
  it("resolves condo re-rentals via billingBbl and preserves unmatched re-rentals without inventing buildings", () => {
    const validBbls = new Set(["1000050010", "3023457501"]);
    const condoMatch = transformNychdcRerental(
      {
        listingKey: "nychdc-rerentals:9000",
        buildingName: "Condo Tower",
        addressRaw: "100 Kent Ave, Brooklyn, NY 11249",
        borough: "Brooklyn",
        bbl: "3023451001",
        billingBbl: "3023457501",
      },
      { validBbls, noticeText: "AVAILABLE UNITS\n$60,000 - $110,000" },
    );
    expect(condoMatch.bbl).toBe("3023457501");
    expect(condoMatch.open_now).toBe(1);

    const unverified = transformNychdcRerental(
      {
        listingKey: "nychdc-rerentals:9001",
        buildingName: "Unmatched Tower",
        addressRaw: "137-39 45TH AVENUE, FLUSHING, NY 11355",
        borough: "Queens",
        zip: "11355",
        bbl: null,
      },
      { validBbls },
    );
    expect(unverified.bbl).toBeNull();
    expect(unverified.address_raw).toBe("137-39 45TH AVENUE, FLUSHING, NY 11355");
    expect(unverified.open_now).toBe(0);

    const outsideBbl = transformNychdcRerental(
      {
        listingKey: "nychdc-rerentals:9002",
        addressRaw: "999 OUTSIDE AVE, BRONX, NY 10451",
        borough: "The Bronx",
        bbl: "2999999999",
      },
      { validBbls },
    );
    expect(outsideBbl.bbl).toBeNull();
    expect(outsideBbl.borough).toBe("Bronx");
    expect(outsideBbl.address_raw).toBe("999 OUTSIDE AVE, BRONX, NY 10451");
  });

  it("leaves out lotteries marked Active when lottery_end_date has passed", () => {
    const expired = transformAffordableRow(
      {
        recordType: "open-lottery",
        bbl: "3032560030",
        lottery_id: "3376",
        lottery_name: "Expired Lottery",
        lottery_status: "Active",
        lottery_end_date: "2026-12-01",
        sourceUrl: "https://data.cityofnewyork.us/resource/vy5i-a666.json",
      },
      { referenceDate: "2026-12-31" },
    );
    expect(expired).toBeNull();

    const active = transformAffordableRow(
      {
        recordType: "open-lottery",
        bbl: "3032560030",
        lottery_id: "3377",
        lottery_name: "Open Lottery",
        lottery_status: "Active",
        lottery_end_date: "2027-01-15",
        unit_count: "12",
        sourceUrl: "https://data.cityofnewyork.us/resource/vy5i-a666.json",
      },
      { referenceDate: "2026-12-31" },
    );
    expect(active?.open_now).toBe(1);
    expect(active?.total_affordable_units).toBe(12);
  });

  it("tags HPD production buildings regardless of 3+-unit filter without marking them open to apply for", () => {
    const prod = transformAffordableRow(
      {
        recordType: "production",
        bbl: "1016910002",
        project_id: "48646",
        project_name: "Draper Hall",
        extended_affordability_status: "Yes",
        extremely_low_income_units: "10",
        all_counted_units: "40",
        sourceUrl: "https://data.cityofnewyork.us/resource/hg8x-zxpr.json",
      },
      { validBbls: new Set(["9999999999"]) },
    );
    expect(prod?.bbl).toBe("1016910002");
    expect(prod?.pathway_kind).toBe("production");
    expect(prod?.open_now).toBe(0);
    expect(prod?.waiting_list).toBe(0);
    expect(prod?.extended_affordability).toBe(1);
    expect(prod?.eli_units).toBe(10);
  });

  it("tags NYCHA BBLs with privately_managed = YES as is_nycha = 1 and nycha_privately_managed = 1", () => {
    const rows = transformNychaRows([
      {
        bbl: "1003440010",
        development: "STANTON STREET",
        borough: "MANHATTAN",
        privately_managed: "YES",
        sourceUrl: "https://data.cityofnewyork.us/resource/3ub5-4rqr.json",
      },
      {
        bbl: "1001110100",
        development: "SMITH",
        borough: "MANHATTAN",
        privately_managed: "NO",
        sourceUrl: "https://data.cityofnewyork.us/resource/3ub5-4rqr.json",
      },
    ]);
    const stanton = rows.find((r) => r.bbl === "1003440010");
    const smith = rows.find((r) => r.bbl === "1001110100");
    expect(stanton?.borough).toBe("Manhattan");
    expect(stanton?.is_nycha).toBe(1);
    expect(stanton?.nycha_privately_managed).toBe(1);
    expect(smith?.is_nycha).toBe(1);
    expect(smith?.nycha_privately_managed).toBe(0);
  });

  it("sets new_deed_flag for ACRIS deeds within 18 months (clamping month-end dates) and hpd_stale_flag", () => {
    const fresh = computeFreshnessRow(
      {
        bbl: "1000110015",
        lastDeedDate: "2025-06-30",
        documentId: "2025063000632001",
        sourceUrl: "https://data.cityofnewyork.us/resource/bnx9-e6tj.json",
      },
      { hpd_last_registration_date: "2025-01-01", hpd_registration_end_date: "2027-09-01" },
      { referenceDate: "2026-12-31" },
    );
    expect(fresh?.new_deed_flag).toBe(1);
    expect(fresh?.hpd_stale_flag).toBe(1);
    expect(fresh?.dps_submetered).toBeNull();

    const oldDeed = computeFreshnessRow(
      {
        bbl: "1000110016",
        lastDeedDate: "2024-01-10",
        documentId: "2024011000000001",
        sourceUrl: "https://data.cityofnewyork.us/resource/bnx9-e6tj.json",
      },
      { hpd_last_registration_date: "2026-08-01", hpd_registration_end_date: "2027-09-01" },
      { referenceDate: "2026-12-31" },
    );
    expect(oldDeed?.new_deed_flag).toBe(0);
    expect(oldDeed?.hpd_stale_flag).toBe(0);
  });

  it("transforms leasing portals and Mitchell-Lama managers while omitting named-person emails", () => {
    const portal = transformLeasingPortal(
      {
        bbl: "1018650040",
        addressRaw: "1 Morningside Drive, New York, NY 10025",
        portalUrl: "https://www.avaloncommunities.com/new-york/avalon-morningside-park",
        portalType: "firm-website-community-page",
        firmName: "AvalonBay Communities",
      },
      new Set(["1018650040"]),
    );
    expect(portal.bbl).toBe("1018650040");
    expect(portal.portal_url).toContain("avaloncommunities.com");

    const manager = transformAffordableManager({
      firmName: "Example Realty Management, Inc.",
      list: "mitchell-lama-managers",
      contactName: "Alex Example",
      email: "alex@example.org",
      emailType: "named-person",
      phone: "(212) 555-0142",
      sourceUrl: "https://www.nyc.gov/site/hpd/services-and-information/qualified-mitchell-lama-property-managers.page",
    });
    expect(manager?.is_mitchell_lama).toBe(1);
    expect(manager?.apply_email).toBeNull();
    expect(manager?.apply_phone).toBe("(212) 555-0142");
    expect(transformAffordableManager({ firmName: "Unknown List Firm", list: "other" })).toBeNull();
  });
});

describe("housinganywhere-nyc declarative recipe (Typesense bootstrap + multi_search)", () => {
  it("replays offline fixtures with USD pricing, forward-dated availability, and bogus-sqft filtering", () => {
    const result = runRecipeFixture("housinganywhere-nyc");
    expect(result.pagesRead).toBe(1);
    expect(result.items).toHaveLength(2);

    const immediate = result.items.find((item) => item.platformListingId === "2123643");
    expect(immediate?.rentMin).toBe(1569);
    expect(immediate?.rentMax).toBe(1569);
    expect(immediate?.availableImmediate).toBe(true);
    expect(immediate?.availableDate).toBeNull();
    expect(immediate?.sqft).toBe(650);
    expect(immediate?.neighborhood).toBe("Bushwick");
    expect(immediate?.ctaUrl).toBe("https://housinganywhere.com/room/ut1457726/us/Brooklyn/central-ave");

    const future = result.items.find((item) => item.platformListingId === "2459619");
    expect(future?.rentMin).toBe(2650);
    expect(future?.rentMax).toBe(2790);
    expect(future?.availableImmediate).toBe(false);
    expect(future?.availableDate).toBe("2027-02-01");
    expect(future?.sqft).toBeNull();
  });

  it("bootstraps Typesense config, paginates across multiple pages, and rejects missing config or untrusted hosts", async () => {
    const bootstrapHtml = `<html><script>window.__PRELOADED_CONFIG__ = {"typesense":{"host":"https://typesense.hainternal.dev","collection":"prod_test","apiKey":"test-key"}};</script></html>`;
    expect(extractPreloadedJson(bootstrapHtml)?.typesense?.apiKey).toBe("test-key");
    expect(extractPreloadedJson("<html>no config</html>")).toBeNull();

    const calls = [];
    const mockFetch = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", headers: init?.headers, body: init?.body });
      if (String(url).includes("New-York--United-States")) {
        return new Response(bootstrapHtml, { status: 200 });
      }
      const reqBody = JSON.parse(String(init?.body ?? "{}"));
      const page = reqBody.searches?.[0]?.page ?? 1;
      const doc =
        page === 1
          ? {
              internalID: 55001,
              street: "Bedford Ave",
              neighborhood: "Williamsburg",
              city: "Brooklyn",
              propertyType: "APARTMENT",
              unitTypePath: "/room/ut55001/us/Brooklyn/bedford-ave",
              pricingValues: { flat: 3100, monthly: null },
              bookableDateFromStart: "2027-03-01T00:00:00Z",
              facility_bedroom_count: "1",
              facility_total_size: "75",
            }
          : {
              internalID: 55002,
              street: "Kent Ave",
              neighborhood: "Williamsburg",
              city: "Brooklyn",
              propertyType: "STUDIO",
              unitTypePath: "/room/ut55002/us/Brooklyn/kent-ave",
              pricingValues: { flat: 2800, monthly: null },
              bookableDateFromStart: "0001-01-01T00:00:00Z",
              facility_bedroom_count: "0",
              facility_total_size: "520",
            };
      return new Response(
        JSON.stringify({
          results: [{ found: 150, page, grouped_hits: [{ hits: [{ document: doc }] }] }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const result = await runRecipeLive("housinganywhere-nyc", { fetchImpl: mockFetch, sleepImpl: async () => {} });
    expect(calls).toHaveLength(3);
    expect(calls[1].url).toBe("https://typesense.hainternal.dev/multi_search?use_cache=true");
    expect(calls[1].method).toBe("POST");
    expect(calls[1].headers?.["x-typesense-api-key"]).toBe("test-key");
    expect(result.pagesRead).toBe(2);
    expect(result.items).toHaveLength(2);
    expect(result.items[0].rentMin).toBe(3100);
    expect(result.items[0].availableDate).toBe("2027-03-01");
    expect(result.items[0].sqft).toBeNull();
    expect(result.items[1].sqft).toBe(520);

    // Missing __PRELOADED_CONFIG__ throws cleanly
    await expect(
      runRecipeLive("housinganywhere-nyc", {
        fetchImpl: async () => new Response("<html><body>No config</body></html>", { status: 200 }),
        sleepImpl: async () => {},
      }),
    ).rejects.toThrow("missing Typesense host");

    // Untrusted bootstrap host is rejected (SSRF protection)
    await expect(
      runRecipeLive("housinganywhere-nyc", {
        fetchImpl: async () =>
          new Response(
            `<html><script>window.__PRELOADED_CONFIG__ = {"typesense":{"host":"https://evil.example","collection":"prod","apiKey":"k"}};</script></html>`,
            { status: 200 },
          ),
        sleepImpl: async () => {},
      }),
    ).rejects.toThrow("untrusted Typesense host");
  });
});
