import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { handleSitemapRoute } from "../../src/worker/sitemaps";
import { seedFixtureDatabase } from "./fixture";
import { createSqliteD1Adapter } from "./sqlite-d1";

const SITE = "https://nyc-rentals.laudebugs.me";

const fixtureDb = () => createSqliteD1Adapter(seedFixtureDatabase());

async function readSitemap(path: string) {
  const response = await handleSitemapRoute(new Request(`${SITE}${path}`), { DB: fixtureDb() });
  const xml = (await response?.text()) ?? "";
  return {
    status: response?.status,
    paths: [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url?.replace(SITE, "")),
  };
}

describe("the sitemaps", () => {
  it("name one file for the pages and one for each borough", async () => {
    const { paths } = await readSitemap("/sitemap.xml");
    expect(paths).toHaveLength(6);
    expect(paths).toContain("/sitemaps/buildings-staten-island.xml");
  });

  it("list the main pages and the managers", async () => {
    const { paths } = await readSitemap("/sitemaps/pages.xml");
    expect(paths.slice(0, 5)).toEqual(["/", "/affordable", "/managers", "/terms", "/privacy"]);
    expect(paths.slice(5).every((path) => path?.startsWith("/managers/"))).toBe(true);
    expect(paths.length).toBeGreaterThan(5);
  });

  it("list the buildings of one borough", async () => {
    const { paths } = await readSitemap("/sitemaps/buildings-brooklyn.xml");
    expect(paths).toEqual(["/buildings/3020000010"]);
  });

  it("answer 404 for a file that does not exist", async () => {
    expect((await readSitemap("/sitemaps/buildings-boston.xml")).status).toBe(404);
  });

  it("ask search engines to come back when the database fails", async () => {
    const broken = createSqliteD1Adapter(new DatabaseSync(":memory:"));
    const response = await handleSitemapRoute(new Request(`${SITE}/sitemaps/pages.xml`), { DB: broken });
    expect(response?.status).toBe(503);
  });

  it("leave other addresses to the rest of the app", () => {
    expect(handleSitemapRoute(new Request(`${SITE}/terms`), { DB: fixtureDb() })).toBeNull();
  });
});
