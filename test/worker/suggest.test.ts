import { afterEach, describe, expect, it, vi } from "vitest";
import type { SuggestResponse } from "../../src/shared/types";
import { handleSuggest } from "../../src/worker/api/suggest";

type Row = Record<string, unknown>;

/** Answers each query with the rows of the table that it reads first. */
function databaseOf(rows: Partial<Record<string, Row[]>>) {
  const answer = (sql: string) => ({ results: rows[/FROM (\w+)/.exec(sql)?.[1] ?? ""] ?? [] });
  return {
    prepare: (sql: string) => ({ bind: () => ({ all: async () => answer(sql) }) }),
  } as unknown as D1Database;
}

const building = { bbl: "1000410001", address: "66 PINE STREET", borough: "Manhattan", zipcode: "10005" };
const PINE = { ...building, latitude: 40.7064, longitude: -74.0077, units_res: 650, active_listing_count: 1 };

const cityFeature = (housenumber: string, bbl: string) => ({
  geometry: { coordinates: [-74.0077, 40.7064] },
  properties: { housenumber, street: "PINE STREET", borough: "Manhattan", addendum: { pad: { bbl } } },
});

async function suggestionsFor(text: string, db = databaseOf({})) {
  const request = new Request(`https://example.com/api/suggest?${new URLSearchParams({ text })}`);
  const { suggestions } = (await (await handleSuggest(request, db)).json()) as SuggestResponse;
  return suggestions;
}

afterEach(() => vi.unstubAllGlobals());

describe("handleSuggest", () => {
  it("adds the city's other addresses once, and leaves out a building we hold", async () => {
    const features = [
      cityFeature("66", "1000410001"),
      cityFeature("68", "1"),
      cityFeature("68", "1"),
      { properties: { name: "No point" } },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ features })));
    const found = await suggestionsFor("6 pine", databaseOf({ buildings: [PINE] }));
    expect(found.map((one) => [one.kind, "address" in one && one.address])).toEqual([
      ["building", "66 PINE STREET"],
      ["address", "68 PINE STREET"],
    ]);
  });

  it("still answers from our own data when the city's lookup is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await suggestionsFor("66 pine", databaseOf({ buildings: [PINE] }))).toHaveLength(1);
  });

  it("mixes managers, stations and boroughs without asking the city", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const station = { stop_id: "R1", name: "Brook Av", lines_json: '["6","6X"]', latitude: 40.8, longitude: -73.9 };
    const db = databaseOf({
      entity_application_policies: [{ entity_name: "The Brook Organization" }],
      transit_stops: [station],
    });
    const found = await suggestionsFor("brook", db);
    expect(found.map(({ kind }) => kind)).toEqual(["borough", "manager", "station"]);
    expect(found[1]).toEqual({ kind: "manager", name: "The Brook Organization", slug: "the-brook-organization" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("suggests nothing for one letter", async () => {
    expect(await suggestionsFor("p", databaseOf({ buildings: [PINE] }))).toEqual([]);
  });
});
