import { describe, expect, it } from "vitest";
import { type LimitEnv, refuseTooMany, visitorOf } from "../../src/worker/visitor-limits";

const SITE = "https://nyc-rentals.laudebugs.me";
const OUR_PAGES = { "sec-fetch-site": "same-origin" };

interface Call {
  counter: string;
  key: string;
  delta?: number;
}

/** Counters that note each call, and refuse when `isFull`. */
function counters({ isFull = false } = {}) {
  const calls: Call[] = [];
  const counter = (name: string): RateLimit => ({
    async limit(options) {
      calls.push({ counter: name, ...options });
      return { success: !isFull };
    },
  });
  const names = ["PAGE_LIMIT", "LIST_LIMIT", "DETAIL_LIMIT", "MAP_LIMIT", "OUTSIDER_LIMIT"];
  const env: LimitEnv = Object.fromEntries(names.map((name) => [name, counter(name)]));
  return { env, calls };
}

const visit = (path: string, headers: Record<string, string> = {}) =>
  new Request(`${SITE}${path}`, { headers: { "cf-connecting-ip": "203.0.113.7", ...headers } });

describe("the limits for one visitor", () => {
  it.each([
    ["/affordable", "PAGE_LIMIT", 1],
    ["/sitemaps/buildings-queens.xml", "PAGE_LIMIT", 1],
    ["/buildings/1000410001", "DETAIL_LIMIT", 1],
    ["/managers/rose", "DETAIL_LIMIT", 1],
    ["/api/buildings/1000410001", "DETAIL_LIMIT", 1],
    ["/api/managers", "LIST_LIMIT", 1],
    ["/api/buildings?limit=50", "LIST_LIMIT", 1],
    ["/api/buildings?limit=200", "LIST_LIMIT", 4],
    ["/map/nyc.pmtiles", "MAP_LIMIT", 1],
  ])("count %s with %s, as %i", async (path, counter, delta) => {
    const { env, calls } = counters();
    expect(await refuseTooMany(visit(path, OUR_PAGES), env)).toBeNull();
    expect(calls).toEqual([{ counter, key: "203.0.113.7", delta }]);
  });

  it("are lower for data that no page of ours asked for", async () => {
    const { env, calls } = counters();
    await refuseTooMany(visit("/api/buildings/1000410001"), env);
    await refuseTooMany(visit("/api/buildings", { "sec-fetch-site": "cross-site" }), env);
    expect(calls.map(({ counter }) => counter)).toEqual(["OUTSIDER_LIMIT", "OUTSIDER_LIMIT"]);
  });

  it("weigh rows more heavily there", async () => {
    const { env, calls } = counters();
    await refuseTooMany(visit("/api/buildings?limit=200"), env);
    await refuseTooMany(visit("/api/buildings"), env);
    expect(calls.map(({ delta }) => delta)).toEqual([20, 5]);
  });

  it.each(["1e99", "Infinity", "-5", "abc"])(
    "count a list of %s rows with a number the counter takes",
    async (rows) => {
      const { env, calls } = counters();
      await refuseTooMany(visit(`/api/buildings?limit=${rows}`, OUR_PAGES), env);
      await refuseTooMany(visit(`/api/buildings/1000410001?limit=${rows}`, OUR_PAGES), env);
      expect(calls[0]?.delta).toBeGreaterThanOrEqual(1);
      expect(calls[0]?.delta).toBeLessThanOrEqual(10);
      expect(calls[1]?.delta).toBe(1);
    },
  );

  it("know our own pages in a browser that does not name the asking site", async () => {
    const { env, calls } = counters();
    await refuseTooMany(visit("/api/managers", { referer: `${SITE}/managers` }), env);
    await refuseTooMany(visit("/api/managers", { referer: `${SITE}.example.com/` }), env);
    expect(calls.map(({ counter }) => counter)).toEqual(["LIST_LIMIT", "OUTSIDER_LIMIT"]);
  });

  it("answer 429 and say how long to wait", async () => {
    const { env } = counters({ isFull: true });
    const data = await refuseTooMany(visit("/api/buildings"), env);
    expect(data?.status).toBe(429);
    expect(data?.headers.get("retry-after")).toBe("60");
    expect(await data?.json()).toEqual({ error: "Too many requests. Wait a minute, then try again." });
    expect((await refuseTooMany(visit("/terms"), env))?.status).toBe(429);
  });

  it("let everyone through when the counter fails or is not set up", async () => {
    const broken: RateLimit = { limit: () => Promise.reject(new Error("down")) };
    expect(await refuseTooMany(visit("/terms"), { PAGE_LIMIT: broken })).toBeNull();
    expect(await refuseTooMany(visit("/terms"), {})).toBeNull();
  });

  it("do not count this computer", async () => {
    const { env, calls } = counters({ isFull: true });
    expect(await refuseTooMany(visit("/terms", { "cf-connecting-ip": "127.0.0.1" }), env)).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("the visitor behind an address", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2"],
    ["2001:db8:1:2::1", "2001:db8:1:2"],
    ["2001:db8::1", "2001:db8:0:0"],
  ])("of %s is %s", (address, visitor) => {
    expect(visitorOf(address)).toBe(visitor);
  });
});
