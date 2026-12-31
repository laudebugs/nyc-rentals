import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractBalancedJson, nextOccurrenceMmDd } from "../../src/worker/ingest/operator-utils";
import { runPipelineById } from "../../src/worker/ingest/runner";
import { matchOperatorFixtureResponse } from "./operator-fixtures";
import { createMigratedDb, createSqliteD1Adapter } from "./sqlite-d1";

function createStrictOperatorFetch(): typeof fetch {
  return async function strictOperatorFetch(this: unknown, input) {
    if (this !== undefined && this !== globalThis) {
      throw new TypeError("Illegal invocation");
    }
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return matchOperatorFixtureResponse(url) ?? new Response("Not mocked", { status: 404 });
  };
}

describe("Direct-operator utilities", () => {
  it("extracts balanced JSON objects and arrays across escaped strings", () => {
    const text = `prefix={"a":"hello \\"} world","b":[1,{"c":2}]}trailing`;
    expect(extractBalancedJson(text, text.indexOf("="))).toEqual({ a: 'hello "} world', b: [1, { c: 2 }] });
  });

  it("resolves MM/DD availability dates across forward and backward year boundaries", () => {
    expect(nextOccurrenceMmDd("01/08", "2026-12-31T07:00:00Z")).toBe("2027-01-08");
    expect(nextOccurrenceMmDd("12/20", "2026-12-31T07:00:00Z")).toBe("2026-12-20");
    expect(nextOccurrenceMmDd("12/20", "2027-01-05T00:00:00Z")).toBe("2026-12-20");
    expect(nextOccurrenceMmDd("02/31", "2026-12-31T07:00:00Z")).toBeNull();
  });
});

describe("Five direct-operator Cron pipelines", () => {
  let db: DatabaseSync;
  let d1: D1Database;

  beforeEach(() => {
    db = createMigratedDb();
    d1 = createSqliteD1Adapter(db);
  });

  afterEach(() => {
    db.close();
  });

  it("parses and upserts all five direct-operator sources with NYC filtering and operator-confirmed tier", async () => {
    const fetchImpl = createStrictOperatorFetch();
    const nowMs = Date.parse("2026-12-31T07:00:00Z");

    for (const id of ["avalonbay-communities", "rockrose", "related-rentals", "stonehenge-nyc", "udr"]) {
      const run = await runPipelineById(d1, id, { trigger: "manual", fetchImpl, nowMs });
      expect(run?.status).toBe("succeeded");
      expect(run?.recordsUpserted).toBe(1);
    }

    const avalon = db
      .prepare(
        "SELECT borough, zip, rent, beds, sqft, available_date, available_immediate, availability_tier FROM listings WHERE listing_key = 'avalonbay-communities:AVB-NY026-001-711'",
      )
      .get() as Record<string, unknown>;
    expect(avalon).toEqual({
      borough: "Brooklyn",
      zip: "11201",
      rent: 3250,
      beds: 0,
      sqft: 496,
      available_date: "2027-02-15",
      available_immediate: 0,
      availability_tier: "operator-confirmed",
    });

    // Yonkers non-NYC unit must be filtered out
    const yonkers = db
      .prepare("SELECT 1 FROM listings WHERE listing_key = 'avalonbay-communities:AVB-YONKERS-1'")
      .get();
    expect(yonkers).toBeUndefined();

    const related = db
      .prepare(
        "SELECT address_raw, borough, zip, rent, available_date FROM listings WHERE listing_key = 'related-rentals:31224'",
      )
      .get() as Record<string, unknown>;
    expect(related).toEqual({
      address_raw: "450 West 42nd Street, New York, NY 10036",
      borough: "Manhattan",
      zip: "10036",
      rent: 5895,
      available_date: "2027-02-10",
    });

    const udr = db
      .prepare(
        "SELECT borough, zip, rent, sqft, fees_as_stated FROM listings WHERE listing_key = 'udr:21-chelsea-72683'",
      )
      .get() as Record<string, unknown>;
    expect(udr).toEqual({
      borough: "Manhattan",
      zip: "10011",
      rent: 5143,
      sqft: 449,
      fees_as_stated: "Floor plan: Studio E1E",
    });
  });

  it("closes missing listings on full-pass operators while preserving unseen listings on partial-pass operators", async () => {
    db.exec(`
      INSERT INTO listings (
        listing_key, platform_id, platform_listing_id, listing_url, address_raw, borough,
        rent, beds, lister_role, availability_tier, status, first_seen, last_seen, episode_count
      ) VALUES
        ('rockrose:215-2', 'rockrose', '215-2', 'https://rockrose.com/listing/215-2/', '110 Horatio St', 'Manhattan', 5325, 0, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1),
        ('rockrose:old-99', 'rockrose', 'old-99', 'https://rockrose.com/listing/old-99/', '110 Horatio St', 'Manhattan', 4900, 1, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1),
        ('stonehenge-nyc:unseen-page-2', 'stonehenge-nyc', 'unseen-page-2', 'https://www.stonehengenyc.com/apartments', '100 Main St', 'Manhattan', 4100, 1, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1);
    `);

    const fetchImpl = createStrictOperatorFetch();
    const nowMs = Date.parse("2026-12-31T07:00:00Z");

    const rockroseRun = await runPipelineById(d1, "rockrose", { trigger: "cron", fetchImpl, nowMs });
    expect(rockroseRun?.status).toBe("succeeded");

    const closed = db
      .prepare("SELECT status, off_market_date FROM listings WHERE listing_key = 'rockrose:old-99'")
      .get() as { status: string; off_market_date: string | null };
    expect(closed).toEqual({ status: "off-market", off_market_date: "2026-12-31" });

    const stonehengeRun = await runPipelineById(d1, "stonehenge-nyc", { trigger: "cron", fetchImpl, nowMs });
    expect(stonehengeRun?.status).toBe("succeeded");

    const preserved = db
      .prepare("SELECT status, off_market_date FROM listings WHERE listing_key = 'stonehenge-nyc:unseen-page-2'")
      .get() as { status: string; off_market_date: string | null };
    expect(preserved).toEqual({ status: "active", off_market_date: null });
  });

  it("leaves listings unchanged during dry runs", async () => {
    const fetchImpl = createStrictOperatorFetch();
    const run = await runPipelineById(d1, "avalonbay-communities", {
      trigger: "manual",
      dryRun: true,
      fetchImpl,
      nowMs: Date.parse("2026-12-31T07:00:00Z"),
    });
    expect(run?.status).toBe("dry_run");
    expect(run?.recordsUpserted).toBe(1);
    const count = (db.prepare("SELECT COUNT(*) AS n FROM listings").get() as { n: number }).n;
    expect(count).toBe(0);
  });

  it("aborts full-pass closure when upstream drops more than half of active listings", async () => {
    db.exec(`
      INSERT INTO listings (
        listing_key, platform_id, platform_listing_id, listing_url, address_raw, borough,
        rent, beds, lister_role, availability_tier, status, first_seen, last_seen, episode_count
      ) VALUES
        ('rockrose:215-2', 'rockrose', '215-2', 'https://rockrose.com/listing/215-2/', '110 Horatio St', 'Manhattan', 5325, 0, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1),
        ('rockrose:a', 'rockrose', 'a', 'https://rockrose.com/listing/a/', '110 Horatio St', 'Manhattan', 4500, 1, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1),
        ('rockrose:b', 'rockrose', 'b', 'https://rockrose.com/listing/b/', '110 Horatio St', 'Manhattan', 4600, 1, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1),
        ('rockrose:c', 'rockrose', 'c', 'https://rockrose.com/listing/c/', '110 Horatio St', 'Manhattan', 4700, 1, 'manager', 'operator-confirmed', 'active', '2026-12-20', '2026-12-30', 1);
    `);

    const run = await runPipelineById(d1, "rockrose", {
      trigger: "cron",
      fetchImpl: createStrictOperatorFetch(),
      nowMs: Date.parse("2026-12-31T07:00:00Z"),
    });
    expect(run?.status).toBe("failed");

    const stillActive = (
      db.prepare("SELECT COUNT(*) AS n FROM listings WHERE platform_id = 'rockrose' AND status = 'active'").get() as {
        n: number;
      }
    ).n;
    expect(stillActive).toBe(4);
  });
});
