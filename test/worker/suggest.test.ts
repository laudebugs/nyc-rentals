import type { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SuggestResponse } from "../../src/shared/types";
import { handleSuggest } from "../../src/worker/api/suggest";
import { seedFixtureDatabase } from "./fixture";
import { createSqliteD1Adapter } from "./sqlite-d1";

const cityFeature = (housenumber: string, bbl: string) => ({
  geometry: { coordinates: [-73.9575, 40.7185] },
  properties: { housenumber, street: "BEDFORD AVE", borough: "Brooklyn", addendum: { pad: { bbl } } },
});

describe("handleSuggest", () => {
  let sqlite: DatabaseSync;
  const askCity = vi.fn();

  beforeAll(() => {
    sqlite = seedFixtureDatabase();
  });
  afterAll(() => sqlite.close());
  afterEach(() => {
    askCity.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const ask = (text: string) => {
    vi.stubGlobal("fetch", askCity);
    const request = new Request(`https://example.com/api/suggest?${new URLSearchParams({ text })}`);
    return handleSuggest(request, createSqliteD1Adapter(sqlite));
  };
  const suggestionsFor = async (text: string) => ((await (await ask(text)).json()) as SuggestResponse).suggestions;

  it("adds the city's other addresses once, and leaves out a building we hold", async () => {
    const features = [
      cityFeature("120", "3020000010"),
      cityFeature("1200", "1"),
      cityFeature("1200", "1"),
      { properties: { name: "No point" } },
    ];
    askCity.mockResolvedValue(Response.json({ features }));
    const found = await suggestionsFor("120 bedford");
    expect(found.map((one) => [one.kind, "address" in one && one.address])).toEqual([
      ["building", "120 BEDFORD AVE"],
      ["address", "1200 BEDFORD AVE"],
    ]);
  });

  it("answers from our own data when the city's lookup is down, and keeps that answer nowhere", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    askCity.mockRejectedValue(new Error("down"));
    const response = await ask("120 bedford");
    expect(((await response.json()) as SuggestResponse).suggestions).toHaveLength(1);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["union", "union sq", "14 st-union"])("finds the station 14 St-Union Sq by %j", async (words) => {
    askCity.mockResolvedValue(Response.json({ features: [] }));
    const stations = (await suggestionsFor(words)).filter(({ kind }) => kind === "station");
    expect(stations).toMatchObject([{ name: "14 St-Union Sq", lines: ["N", "Q", "6X"] }]);
  });

  it("finds a manager by another name, and no firm that is only a broker", async () => {
    expect(await suggestionsFor("tfc")).toEqual([{ kind: "manager", name: "TF Cornerstone", slug: "tf-cornerstone" }]);
    expect(await suggestionsFor("broker")).toEqual([]);
    expect(askCity).not.toHaveBeenCalled();
  });

  it("finds ZIP codes, boroughs, and the buildings of a city project by their first letters", async () => {
    const kindsFor = async (words: string) => (await suggestionsFor(words)).map(({ kind }) => kind);
    expect(await kindsFor("112")).toEqual(["zip"]);
    expect(await kindsFor("stat")).toEqual(["borough"]);
    expect(await kindsFor("bedford aff")).toEqual(["project"]);
    expect(await kindsFor("b")).toEqual([]);
  });
});
