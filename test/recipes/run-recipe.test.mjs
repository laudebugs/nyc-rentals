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
import { buildBuildingRow, decodeBuildingCategory } from "../../scripts/ingest/pluto_geo.mjs";
import {
  assertAllowedSourceUrl,
  isForbiddenSourceUrl,
  normalizeAddressForMatch,
  parseDescriptionSections,
  parseNoticeText,
  runRecipeFixture,
  validateRecipe,
} from "../../scripts/recipes/run-recipe.mjs";

describe("run-recipe offline fixture replay", () => {
  it("parses all 27 unique NYCHDC re-rental buildings across pages 1 to 3 with 0 network calls", () => {
    const result = runRecipeFixture("nychdc-rerentals");
    expect(result.pagesRead).toBe(3);
    expect(result.pageCount).toBe(3);
    expect(result.items).toHaveLength(27);
    const ids = new Set(result.items.map((item) => item.platformListingId));
    expect(ids.size).toBe(27);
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

  it("allows official NYC.gov and operator websites", () => {
    expect(isForbiddenSourceUrl("https://www.nychdc.com/api/re-rentals")).toBe(false);
    expect(isForbiddenSourceUrl("https://tfc.com/application-faq")).toBe(false);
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

  it("rejects enrichment records citing forbidden sources", () => {
    expect(() =>
      transformDirectLandlord({
        entityName: "Acme Management",
        sourceUrl: "https://getprospect.com/company/acme",
      }),
    ).toThrow(/Forbidden data-broker source URL/);
  });
});

describe("building_category decoding", () => {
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

  it("sets building_category on merged PLUTO building rows", () => {
    const row = buildBuildingRow({ bbl: "1000050010", borough: "MN", unitsRes: 20 }, { bldgclass: "RM" });
    expect(row?.building_category).toBe("unknown");
  });
});

describe("affordable pathways, NYCHA, and ACRIS freshness", () => {
  it("stores re-rentals with no BBL or an out-of-universe BBL with address intact and no invented building", () => {
    const validBbls = new Set(["1000050010"]);
    const noBbl = transformNychdcRerental(
      {
        listingKey: "nychdc-rerentals:9001",
        buildingName: "Unmatched Tower",
        addressRaw: "137-39 45TH AVENUE, FLUSHING, NY 11355",
        borough: "Queens",
        zip: "11355",
        bbl: null,
      },
      { validBbls, noticeText: "AVAILABLE UNITS\n$60,000 - $110,000" },
    );
    expect(noBbl.bbl).toBeNull();
    expect(noBbl.address_raw).toBe("137-39 45TH AVENUE, FLUSHING, NY 11355");
    expect(noBbl.nychdc_rerental).toBe(1);
    expect(noBbl.open_now).toBe(1);

    const outsideBbl = transformNychdcRerental(
      {
        listingKey: "nychdc-rerentals:9002",
        addressRaw: "999 OUTSIDE AVE, BRONX, NY 10451",
        borough: "Bronx",
        bbl: "2999999999",
      },
      { validBbls },
    );
    expect(outsideBbl.bbl).toBeNull();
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

  it("tags HPD production buildings without marking them open to apply for", () => {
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
      { validBbls: new Set(["1016910002"]) },
    );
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
    expect(stanton?.is_nycha).toBe(1);
    expect(stanton?.nycha_privately_managed).toBe(1);
    expect(smith?.is_nycha).toBe(1);
    expect(smith?.nycha_privately_managed).toBe(0);
  });

  it("sets new_deed_flag for ACRIS deeds within 18 months and hpd_stale_flag when newer than HPD registration", () => {
    const fresh = computeFreshnessRow(
      {
        bbl: "1000110015",
        lastDeedDate: "2026-09-25",
        documentId: "2026100900632001",
        sourceUrl: "https://data.cityofnewyork.us/resource/bnx9-e6tj.json",
      },
      { hpd_last_registration_date: "2026-06-01", hpd_registration_end_date: "2027-09-01" },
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
      firmName: "A-1 Realty Management, Inc.",
      list: "mitchell-lama-managers",
      contactName: "Peter J. Alizio",
      email: "peter@pjalizio.com",
      emailType: "named-person",
      phone: "516-203-3950",
      sourceUrl: "https://www.nyc.gov/site/hpd/services-and-information/qualified-mitchell-lama-property-managers.page",
    });
    expect(manager?.is_mitchell_lama).toBe(1);
    expect(manager?.apply_email).toBeNull();
    expect(manager?.apply_phone).toBe("516-203-3950");
  });
});
