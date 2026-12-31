import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyListingStatsToBuildings,
  cleanListingRow,
  normalizeAvailableDate,
} from "../../scripts/ingest/clean_listings.mjs";
import {
  buildEntitiesAndAssignTiers,
  classifyAgentTier,
  classifyContactSource,
  classifyOwnerTier,
  isPersonEntity,
  sanitizeAgentRecord,
} from "../../scripts/ingest/entities_portfolios.mjs";
import { buildBuildingRow, toSpatialBucket } from "../../scripts/ingest/pluto_geo.mjs";
import { buildInsertSql, normalizeEntityName, writeSqlChunks } from "../../scripts/ingest/sql-helpers.mjs";

describe("pluto_geo", () => {
  it("excludes 1-2 family and non-residential lots (<3 residential units)", () => {
    expect(buildBuildingRow({ bbl: "3000010001", borough: "BK", unitsRes: 2 }, null)).toBeNull();
    expect(buildBuildingRow({ bbl: "1000010010", borough: "MN", unitsRes: 0 }, null)).toBeNull();
  });

  it("returns null spatial buckets when coordinates are null or empty (never 0)", () => {
    expect(toSpatialBucket(null)).toBeNull();
    expect(toSpatialBucket(undefined)).toBeNull();
    expect(toSpatialBucket("")).toBeNull();
    const row = buildBuildingRow({ bbl: "3000010009", borough: "BK", unitsRes: 4 }, null);
    expect(row.lat_bucket).toBeNull();
    expect(row.lon_bucket).toBeNull();
  });

  it("merges PLUTO coordinates, spatial buckets, and num_floors for 3+ unit buildings", () => {
    const row = buildBuildingRow(
      {
        bbl: "1000050010",
        bin: "1000005",
        borough: "MN",
        address: "115 BROAD STREET",
        zipcode: "10004",
        unitsRes: 1320,
        unitsTotal: 1325,
        rgbStabilized: true,
        isCondo: false,
        ownerName: "25 WATER OWNER LLC",
        hpdRegistration: { registrationId: "123", buildingId: "456", lastRegistrationDate: "2026-01-10" },
      },
      { latitude: "40.7027763", longitude: "-74.0107224", numfloors: "32", bldgclass: "D5", cd: "101" },
    );
    expect(row).not.toBeNull();
    expect(row.borough).toBe("Manhattan");
    expect(row.num_floors).toBe(32);
    expect(row.lat_bucket).toBe(toSpatialBucket(40.7027763));
    expect(row.lon_bucket).toBe(toSpatialBucket(-74.0107224));
    expect(row.rgb_stabilized).toBe(1);
    expect(row.hpd_building_id).toBe("456");
  });
});

describe("entities_portfolios and privacy guardrails", () => {
  it("classifies owner and agent portfolio tiers accurately", () => {
    expect(classifyOwnerTier(1)).toBe("single-building");
    expect(classifyOwnerTier(4)).toBe("small");
    expect(classifyOwnerTier(15)).toBe("mid-size");
    expect(classifyOwnerTier(25)).toBe("large");
    expect(classifyAgentTier(0)).toBe("self-managed");
    expect(classifyAgentTier(3)).toBe("small");
    expect(classifyAgentTier(20)).toBe("mid-size");
    expect(classifyAgentTier(80)).toBe("large");
    expect(classifyAgentTier(150)).toBe("institutional");
  });

  it("stores both single-building raw owner tier and institutional agent tier for single-asset LLCs", () => {
    const bldgs = Array.from({ length: 105 }, (_, i) =>
      buildBuildingRow(
        {
          bbl: `100001${String(i).padStart(4, "0")}`,
          borough: "MN",
          unitsRes: 20,
          ownerName: `SINGLE ASSET ${i} LLC`,
        },
        { latitude: 40.75, longitude: -73.98 },
      ),
    );
    const contacts = new Map(
      bldgs.map((b) => [
        b.bbl,
        [{ type: "Agent", businessName: "FIRSTSERVICE RESIDENTIAL", address: "622 3RD AVE", zip: "10017" }],
      ]),
    );
    const agents = [
      {
        entityName: "FirstService Residential",
        entityClass: "property-manager",
        businessPhone: "212-634-8900",
        sourceUrl: "https://www.fsresidential.com/new-york/contact-us/",
        foundVia: "own-website",
      },
    ];
    buildEntitiesAndAssignTiers(bldgs, contacts, agents, []);
    expect(bldgs[0].owner_tier).toBe("single-building");
    expect(bldgs[0].agent_tier).toBe("institutional");
    expect(bldgs[0].has_direct_contact).toBe(1);
  });

  it("flags mortgage-default servicers, omits person names, and keeps corporate servicer names", () => {
    const personServicer = sanitizeAgentRecord({
      entityName: "John Doe",
      displayName: "John Doe",
      entityClass: "mortgage-default-servicing",
      businessPhone: "800-555-0100",
      sourceUrl: "https://example-servicer.com/contact",
      foundVia: "own-website",
    });
    expect(personServicer.isMortgageServicer).toBe(1);
    expect(personServicer.displayName).toBe("Mortgage Default Servicer");

    const corpServicer = sanitizeAgentRecord({
      entityName: "SELENE FINANCE",
      entityClass: "mortgage-default-servicing",
      businessPhone: "800-555-0101",
      sourceUrl: "https://selenefinance.com/contact",
      foundVia: "own-website",
    });
    expect(corpServicer.displayName).toBe("SELENE FINANCE");

    const bldg = buildBuildingRow({ bbl: "3000100001", borough: "BK", unitsRes: 6, ownerName: "REO LLC" }, null);
    const contacts = new Map([[bldg.bbl, [{ type: "Agent", businessName: "GUARDIAN ASSET MANAGEMENT" }]]]);
    const agents = [
      {
        entityName: "Guardian Asset Management",
        entityClass: "mortgage-default-servicing",
        businessPhone: "800-555-0199",
        sourceUrl: "https://guardian.example.com",
        foundVia: "own-website",
      },
    ];
    const { entities } = buildEntitiesAndAssignTiers([bldg], contacts, agents, []);
    const ag = entities.find((e) => e.entity_kind === "agent");
    expect(ag.is_mortgage_servicer).toBe(1);
    expect(bldg.has_direct_contact).toBe(0);
  });

  it("drops contacts with no sourceUrl", () => {
    const clean = sanitizeAgentRecord({
      entityName: "Acme Management LLC",
      entityClass: "property-manager",
      businessPhone: "212-555-0101",
      sourceUrl: null,
    });
    expect(clean.businessPhone).toBeNull();
    expect(clean.contactSourceType).toBe("none");
  });

  it("drops contacts sourced from forum posts", () => {
    expect(classifyContactSource("https://www.reddit.com/r/NYCapartments/comments/abc")).toBe("forum");
    expect(classifyContactSource("https://streeteasy.com/talk/discussion/12345")).toBe("forum");
    const clean = sanitizeAgentRecord({
      entityName: "Acme Realty LLC",
      entityClass: "property-manager",
      businessPhone: "212-555-0102",
      sourceUrl: "https://www.reddit.com/r/NYCapartments/comments/xyz",
    });
    expect(clean.businessPhone).toBeNull();
    expect(clean.contactSourceType).toBe("none");
  });

  it("stores directory-sourced contacts with contact_source_type = directory", () => {
    const clean = sanitizeAgentRecord({
      entityName: "Halstead Management Co",
      entityClass: "property-manager",
      businessPhone: "212-508-7272",
      sourceUrl: "https://maps.google.com/?cid=12345",
      foundVia: "google-places",
    });
    expect(clean.businessPhone).toBe("212-508-7272");
    expect(clean.contactSourceType).toBe("directory");
    expect(clean.contactSourceUrl).toBe("https://maps.google.com/?cid=12345");
  });

  it("stores no contact for person-named entities with entityClass = person", () => {
    const clean = sanitizeAgentRecord({
      entityName: "Jane Smith",
      entityClass: "person",
      businessPhone: "212-555-0144",
      sourceUrl: "https://somefirm.com/team",
    });
    expect(clean.businessPhone).toBeNull();
    expect(clean.businessEmail).toBeNull();
    expect(clean.contactSourceType).toBe("none");
  });

  it("stores no contact for person-named entities with missing entityClass even when repeating a firm phone", () => {
    expect(isPersonEntity({ entityName: "CARLO DIMAGGIO", entityClass: null })).toBe(true);
    const clean = sanitizeAgentRecord({
      entityName: "CARLO DIMAGGIO",
      entityClass: null,
      businessPhone: "718-555-0199",
      sourceUrl: "https://dimaggio-realty.com/contact",
      foundVia: "own-website",
    });
    expect(clean.businessPhone).toBeNull();
    expect(clean.contactSourceType).toBe("none");
  });

  it("omits home mailing addresses for individual owners, individual-owner-as-agent, and person-named agents", () => {
    const bldg = buildBuildingRow({ bbl: "3012340001", borough: "BK", unitsRes: 4, ownerName: "JANE DOE" }, null);
    const contacts = new Map([
      [
        bldg.bbl,
        [
          { type: "IndividualOwner", name: "JANE DOE", address: "123 PRIVATE HOME LN", zip: "11215" },
          { type: "Agent", name: "JANE DOE", address: "123 PRIVATE HOME LN", zip: "11215" },
          { type: "Agent", name: "BOB SMITH", address: "456 PERSON HOME AVE", zip: "11215" },
        ],
      ],
    ]);
    const { entities } = buildEntitiesAndAssignTiers([bldg], contacts, [], []);
    for (const ent of entities) {
      expect(ent.business_address).toBeNull();
      expect(ent.business_zip).toBeNull();
    }
  });

  it.each(["UNAVAILABLE OWNER", "Name Not On File"])("gives buildings of %s no owner and tier unknown", (ownerName) => {
    const bldgs = Array.from({ length: 25 }, (_, i) =>
      buildBuildingRow({ bbl: `10000200${String(i).padStart(2, "0")}`, borough: "MN", unitsRes: 8, ownerName }, null),
    );
    const { entities, links } = buildEntitiesAndAssignTiers(bldgs, new Map());
    expect(entities).toEqual([]);
    expect(links).toEqual([]);
    expect(new Set(bldgs.map((bldg) => bldg.owner_tier))).toEqual(new Set(["unknown"]));
  });

  it("does not double-count portfolio totals when duplicate Agent rows normalize to the same entity", () => {
    const bldg = buildBuildingRow({ bbl: "1002000001", borough: "MN", unitsRes: 20, ownerName: "ACME LLC" }, null);
    const contacts = new Map([
      [
        bldg.bbl,
        [
          { type: "Agent", businessName: "REM RESIDENTIAL LLC", address: "100 PARK AVE", zip: "10017" },
          { type: "Agent", businessName: "R.E.M. RESIDENTIAL INC", address: "100 PARK AVE", zip: "10017" },
        ],
      ],
    ]);
    const { entities, links } = buildEntitiesAndAssignTiers([bldg], contacts, [], []);
    const rem = entities.find((e) => e.entity_kind === "agent");
    expect(rem.buildings_count).toBe(1);
    expect(rem.units_count).toBe(20);
    expect(links.filter((l) => l.role === "agent")).toHaveLength(1);
  });

  it("merges matching property-manager contacts using contactSourceUrl and handles singular platform-match", () => {
    expect(classifyContactSource("https://related.com", "platform-match")).toBe("platforms-match");
    const bldg = buildBuildingRow({ bbl: "1001000001", borough: "MN", unitsRes: 50, ownerName: "R LLC" }, null);
    const contacts = new Map([[bldg.bbl, [{ type: "Agent", businessName: "RELATED RENTALS" }]]]);
    const platforms = [
      {
        name: "Related Rentals",
        type: "developer-direct-leasing",
        whoCanPost: "property-manager",
        contactPhone: "212-801-1000",
        website: "https://www.relatedrentals.com",
        sourceUrl: "https://www.relatedrentals.com/search",
        contactSourceUrl: "https://www.relatedrentals.com/contact-us",
      },
    ];
    const { entities } = buildEntitiesAndAssignTiers([bldg], contacts, [], platforms);
    const ag = entities.find((e) => e.entity_kind === "agent");
    expect(ag.business_phone).toBe("212-801-1000");
    expect(ag.contact_source_type).toBe("platforms-match");
    expect(ag.contact_source_url).toBe("https://www.relatedrentals.com/contact-us");
  });
});

describe("clean_listings and observed rent aggregation", () => {
  it("joins condo listings via COALESCE(billingBbl, bbl)", () => {
    const validBbls = new Set(["1000167501"]);
    const cleaned = cleanListingRow(
      {
        listingKey: "propertyclub:1",
        platformId: "propertyclub",
        listingUrl: "https://propertyclub.nyc/1",
        bbl: "1000161022",
        billingBbl: "1000167501",
        rent: 4500,
        lastSeen: "2026-12-30",
      },
      validBbls,
    );
    expect(cleaned.bbl).toBe("1000167501");
    expect(cleaned.raw_bbl).toBe("1000161022");
    expect(cleaned.billing_bbl).toBe("1000167501");
  });

  it("preserves unmatched (bbl: null) listings for the area feed", () => {
    const cleaned = cleanListingRow(
      {
        listingKey: "listings-project:99",
        platformId: "listings-project",
        listingUrl: "https://listingsproject.com/99",
        bbl: null,
        borough: "Brooklyn",
        rent: 2800,
        moveOutDate: "2027-05-01",
        lastSeen: "2026-12-30",
      },
      new Set(["3000010001"]),
    );
    expect(cleaned.bbl).toBeNull();
    expect(cleaned.geo_valid).toBe(1);
    expect(cleaned.move_out_date).toBe("2027-05-01");
  });

  it("excludes London-HQ uhomes listings from NYC map pins (bbl = null, geo_valid = 0)", () => {
    const cleaned = cleanListingRow(
      {
        listingKey: "uhomes:42",
        platformId: "uhomes",
        listingUrl: "https://uhomes.com/42",
        addressRaw: "2 Dyott St, London",
        bbl: "1000010010",
        rent: 2200,
        lastSeen: "2026-12-30",
      },
      new Set(["1000010010"]),
    );
    expect(cleaned.bbl).toBeNull();
    expect(cleaned.geo_valid).toBe(0);
  });

  it("normalizes unparsed now/asap/available now availableDate and guards non-numeric sqft", () => {
    expect(normalizeAvailableDate("now", "2026-12-30")).toEqual({
      availableDate: "2026-12-30",
      availableImmediate: 1,
    });
    expect(normalizeAvailableDate("ASAP", "2026-12-30")).toEqual({
      availableDate: "2026-12-30",
      availableImmediate: 1,
    });
    expect(normalizeAvailableDate("available now", "2026-12-30")).toEqual({
      availableDate: "2026-12-30",
      availableImmediate: 1,
    });
    expect(normalizeAvailableDate("2027-03-01", "2026-12-30")).toEqual({
      availableDate: "2027-03-01",
      availableImmediate: 0,
    });
    const badSqft = cleanListingRow(
      { listingKey: "x:1", platformId: "x", listingUrl: "https://x/1", sqft: "N/A", lastSeen: "2026-12-30" },
      new Set(),
    );
    expect(badSqft.sqft).toBeNull();
  });

  it("aggregates observed building min, median, max rent and listing counts", () => {
    const bldg = buildBuildingRow({ bbl: "4000170028", borough: "QN", unitsRes: 100 }, null);
    const listings = [
      cleanListingRow(
        {
          listingKey: "a:1",
          platformId: "a",
          listingUrl: "https://a/1",
          bbl: "4000170028",
          rent: 3000,
          availableDate: "now",
          lastSeen: "2026-12-30",
        },
        new Set(["4000170028"]),
      ),
      cleanListingRow(
        {
          listingKey: "a:2",
          platformId: "a",
          listingUrl: "https://a/2",
          bbl: "4000170028",
          rent: 4000,
          availableDate: "2027-02-01",
          lastSeen: "2026-12-30",
        },
        new Set(["4000170028"]),
      ),
      cleanListingRow(
        {
          listingKey: "a:3",
          platformId: "a",
          listingUrl: "https://a/3",
          bbl: "4000170028",
          rent: 5000,
          moveOutDate: "2027-04-01",
          lastSeen: "2026-12-30",
        },
        new Set(["4000170028"]),
      ),
    ];
    applyListingStatsToBuildings([bldg], listings);
    expect(bldg.observed_rent_min).toBe(3000);
    expect(bldg.observed_rent_median).toBe(4000);
    expect(bldg.observed_rent_max).toBe(5000);
    expect(bldg.observed_listing_count).toBe(3);
    expect(bldg.forward_dated_count).toBe(2);
  });

  it("removes the chunks that a longer, earlier run left, and no other file", () => {
    const outDir = mkdtempSync(join(tmpdir(), "seed-chunks-"));
    try {
      writeFileSync(join(outDir, "03-links-extra-0001.sql"), "");
      const rows = [{ bbl: "1" }, { bbl: "2" }, { bbl: "3" }];
      writeSqlChunks(outDir, "03-links", "building_entities", rows, null, 1);
      writeSqlChunks(outDir, "03-links", "building_entities", rows.slice(0, 2), null, 1);
      expect(readdirSync(outDir).sort()).toEqual(["03-links-0001.sql", "03-links-0002.sql", "03-links-extra-0001.sql"]);
    } finally {
      rmSync(outDir, { recursive: true });
    }
  });

  it("escapes SQL strings safely and normalizes corporate suffixes and dotted initials", () => {
    expect(normalizeEntityName("R.E.M. Residential, LLC")).toBe("REM RESIDENTIAL");
    expect(normalizeEntityName("REM Residential Inc.")).toBe("REM RESIDENTIAL");
    const sql = buildInsertSql("data_sources", ["source_id", "name"], { source_id: "s1", name: "O'Connor's" });
    expect(sql).toBe("INSERT OR REPLACE INTO data_sources (source_id, name) VALUES ('s1', 'O''Connor''s');");
  });
});
