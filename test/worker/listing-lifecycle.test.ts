import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { runPipelineById } from "../../src/worker/ingest/runner";
import { createMigratedDb, createSqliteD1Adapter } from "./sqlite-d1";

const PER_PAGE = 100;
const BOOTSTRAP_HTML = `<script>window.__PRELOADED_CONFIG__ = {"typesense":{"host":"https://typesense.hainternal.dev","collection":"homes","apiKey":"public"}};</script>`;

const home = (id: number, changes: object = {}) => ({
  internalID: id,
  propertyType: "APARTMENT",
  unitTypePath: `/room/ut${id}/us/Brooklyn/central-ave`,
  street: "Central Ave",
  city: "Brooklyn",
  pricingValues: { flat: 2000 },
  bookableDateFromStart: "0001-01-01T00:00:00Z",
  ...changes,
});
type Home = ReturnType<typeof home>;

/** The site as it is on one day. It serves its homes page by page. */
const siteWith =
  (homes: Home[], { failingPage = 0 } = {}): typeof fetch =>
  async (input, init) => {
    if (!String(input).includes("multi_search")) {
      return new Response(BOOTSTRAP_HTML, { headers: { "content-type": "text/html" } });
    }
    const { page } = JSON.parse(String(init?.body)).searches[0] as { page: number };
    if (page === failingPage) return Response.json({ results: [{ error: "Busy" }] });
    const homesOnPage = homes.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    return Response.json({
      results: [{ found: homes.length, grouped_hits: homesOnPage.map((document) => ({ hits: [{ document }] })) }],
    });
  };

let db: DatabaseSync;

beforeEach(() => {
  db = createMigratedDb();
});

const readSite = (day: string, fetchImpl: typeof fetch) =>
  runPipelineById(createSqliteD1Adapter(db), "housinganywhere-nyc", {
    trigger: "cron",
    fetchImpl,
    nowMs: Date.parse(`${day}T07:00:00Z`),
  });

const readListing = (id: number) => ({
  ...db
    .prepare("SELECT status, first_seen, last_seen, off_market_date, episode_count FROM listings WHERE listing_key = ?")
    .get(`housinganywhere:${id}`),
});
const countActive = () => db.prepare("SELECT COUNT(*) AS n FROM listings WHERE status = 'active'").get()?.n;

describe("listings on and off the market", () => {
  it("closes a listing on the first day it is missing, and never moves that day", async () => {
    await readSite("2026-12-01", siteWith([home(1), home(2)]));
    await readSite("2026-12-02", siteWith([home(1)]));
    await readSite("2026-12-03", siteWith([home(1)]));
    expect(readListing(2)).toEqual({
      status: "off-market",
      first_seen: "2026-12-01",
      last_seen: "2026-12-01",
      off_market_date: "2026-12-02",
      episode_count: 1,
    });
    expect(readListing(1)).toMatchObject({ status: "active", first_seen: "2026-12-01", last_seen: "2026-12-03" });
  });

  it("starts a new episode when a listing comes back, and keeps the old one", async () => {
    await readSite("2026-12-01", siteWith([home(1), home(2)]));
    await readSite("2026-12-02", siteWith([home(1)]));
    await readSite("2026-12-09", siteWith([home(1), home(2)]));
    await readSite("2026-12-10", siteWith([home(1), home(2)]));
    expect(readListing(2)).toEqual({
      status: "active",
      first_seen: "2026-12-09",
      last_seen: "2026-12-10",
      off_market_date: null,
      episode_count: 2,
    });
    expect(db.prepare("SELECT * FROM listing_episodes").all()).toEqual([
      {
        listing_key: "housinganywhere:2",
        first_seen: "2026-12-01",
        last_seen: "2026-12-01",
        off_market_date: "2026-12-02",
      },
    ]);
  });

  it("reads every page, so a listing on a later page stays open", async () => {
    const homes = Array.from({ length: PER_PAGE * 2 + 1 }, (_, index) => home(index + 1));
    const run = await readSite("2026-12-01", siteWith(homes));
    expect(run).toMatchObject({ status: "succeeded", recordsFetched: homes.length });
    await readSite("2026-12-02", siteWith(homes));
    expect(countActive()).toBe(homes.length);
  });

  it("closes nothing when a page fails", async () => {
    const homes = Array.from({ length: PER_PAGE + 1 }, (_, index) => home(index + 1));
    await readSite("2026-12-01", siteWith(homes));
    const run = await readSite("2026-12-02", siteWith(homes, { failingPage: 2 }));
    expect(run).toMatchObject({ status: "failed", errorMessage: "HousingAnywhere page 2 has no results" });
    expect(countActive()).toBe(homes.length);
  });

  it("closes nothing when the site suddenly shows less than half of its homes", async () => {
    await readSite("2026-12-01", siteWith([home(1), home(2), home(3)]));
    const run = await readSite("2026-12-02", siteWith([home(1)]));
    expect(run).toMatchObject({
      status: "failed",
      errorMessage: "housinganywhere shows only 1 listings, but 3 were active",
    });
    expect(countActive()).toBe(3);
  });

  it("keeps a home open that lost its price, and leaves other sites alone", async () => {
    db.exec(`INSERT INTO listings (listing_key, platform_id, listing_url, first_seen, last_seen)
             VALUES ('sunny:1', 'sunny', 'https://sunny.test/1', '2026-12-01', '2026-12-01')`);
    await readSite("2026-12-01", siteWith([home(1), home(2)]));
    await readSite("2026-12-02", siteWith([home(1), home(2, { pricingValues: {} })]));
    expect(readListing(2)).toMatchObject({ status: "active", last_seen: "2026-12-01" });
    expect(countActive()).toBe(3);
  });
});
