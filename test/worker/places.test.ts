import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlacesResponse } from "../../src/shared/types";
import { handlePlaces } from "../../src/worker/api/places";

const feature = (housenumber: string, street: string, bbl: string) => ({
  geometry: { coordinates: [-74.0077, 40.7064] },
  properties: { housenumber, street, borough: "Manhattan", postalcode: "10005", addendum: { pad: { bbl } } },
});

/** A table of buildings that holds the given ones. */
const holding = (...bbls: string[]) =>
  ({
    prepare: () => ({ bind: () => ({ all: async () => ({ results: bbls.map((bbl) => ({ bbl })) }) }) }),
  }) as unknown as D1Database;

const ask = (text: string, db = holding()) =>
  handlePlaces(new Request(`https://example.com/api/places?${new URLSearchParams({ text })}`), db);

afterEach(() => vi.unstubAllGlobals());

describe("handlePlaces", () => {
  it("gives each address once, with its point and whether we hold its building", async () => {
    const features = [
      feature("66", "PINE STREET", "1000410001"),
      feature("66", "PINE STREET", "1000410001"),
      feature("68", "PINE STREET", "1"),
      { properties: { name: "No point" } },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ features })));
    const { places } = (await (await ask("66 pine", holding("1000410001"))).json()) as PlacesResponse;
    expect(places.map(({ address, isApartmentBuilding }) => [address, isApartmentBuilding])).toEqual([
      ["66 PINE STREET", true],
      ["68 PINE STREET", false],
    ]);
    expect(places[0]).toMatchObject({ latitude: 40.7064, longitude: -74.0077 });
  });

  it("asks the city nothing for two letters", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await (await ask("66")).json()).toEqual({ places: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("answers 502 when the city's lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    expect((await ask("66 pine")).status).toBe(502);
  });
});
