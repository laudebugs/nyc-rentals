import { describe, expect, it } from "vitest";
import {
  areaListingsQuery,
  buildingsQuery,
  changeSearch,
  chosenFilters,
  clearFilters,
  readBusClasses,
  readExplorerSearch,
  readMapView,
  readOverlays,
  writeMapView,
  writeOverlays,
} from "../../src/web/explorer/search";
import { formatAddress } from "../../src/web/lib/address";

const DOWNTOWN = { west: -74.02, south: 40.7, east: -73.97, north: 40.73 };

describe("readExplorerSearch", () => {
  it("keeps what it knows and drops the rest", () => {
    expect(
      readExplorerSearch({
        borough: "Queens",
        owners: "small,huge,large",
        beds: 0,
        direct: "true",
        junk: 1,
        walk: "x",
      }),
    ).toEqual({ borough: "Queens", owners: "small,large", beds: 0, direct: true });
  });

  it("reads a ZIP code that the router turned into a number", () => {
    expect(readExplorerSearch({ q: 10036, building: 1010007501 })).toEqual({ q: "10036", building: "1010007501" });
  });

  it("does not take an empty number for zero, which would mean a studio", () => {
    expect(readExplorerSearch({ beds: "", maxRent: " " })).toEqual({});
  });
});

describe("changeSearch", () => {
  it("starts at the first page after a new filter, and keeps the page otherwise", () => {
    const search = { page: 3, building: "1010007501", maxRent: 3000 };
    expect(changeSearch(search, { maxRent: 4000 })).toEqual({ maxRent: 4000 });
    expect(changeSearch(search, { at: "40.7,-74,12" })).toEqual({ ...search, at: "40.7,-74,12" });
  });

  it("starts at the first page once the map moves, unless an address is looked for in the whole city", () => {
    const search = { page: 20, at: "40.7,-74,13" };
    expect(changeSearch(search, { at: "40.7,-74,16" })).toEqual({ at: "40.7,-74,16" });
    expect(changeSearch({ ...search, q: "gold" }, { at: "40.7,-74,16" }).page).toBe(20);
  });

  it("clears the filters and leaves the map as it is", () => {
    expect(clearFilters({ q: "gold st", beds: 1, at: "40.7,-74,12", layers: "bus" })).toEqual({
      at: "40.7,-74,12",
      layers: "bus",
    });
  });
});

describe("the queries", () => {
  it("puts a range in order for the API, and leaves the fields as typed", () => {
    const search = readExplorerSearch({ minRent: 4000, maxRent: 2000 });
    expect(search).toEqual({ minRent: 4000, maxRent: 2000 });
    expect(buildingsQuery(search, null).toString()).toBe("minRent=2000&maxRent=4000");
  });

  it("counts a landlord with one building as a small one", () => {
    expect(buildingsQuery({ owners: "small,large" }, null).get("ownerTier")).toBe("single-building,small,large");
  });

  it("looks on the map, but in the whole city for a typed address", () => {
    expect(buildingsQuery({}, DOWNTOWN).get("bbox")).toBe("-74.02000,40.70000,-73.97000,40.73000");
    expect(buildingsQuery({ q: "gold st" }, DOWNTOWN).has("bbox")).toBe(false);
  });

  it("means the subway by a walk, not the nearest bike", () => {
    expect(buildingsQuery({ walk: 5 }, null).toString()).toBe("transitMode=subway&maxWalkMin=5");
  });

  it("sends area listings only the filters they know", () => {
    expect(areaListingsQuery({ beds: 0, opens: "soon", owners: "small" }).toString()).toBe("beds=0&opens=soon");
  });
});

describe("chosenFilters", () => {
  it("names each filter, and removes one without touching the others", () => {
    const search = { minRent: 2000, maxRent: 3000, owners: "small,large", beds: 0 };
    const filters = chosenFilters(search);
    expect(filters.map(({ label }) => label)).toEqual([
      "$2,000 to $3,000",
      "Studio",
      "Small landlords",
      "Large portfolios",
    ]);
    expect(changeSearch(search, filters[0]?.without ?? {})).toEqual({ owners: "small,large", beds: 0 });
    expect(changeSearch(search, filters[2]?.without ?? {}).owners).toBe("large");
  });
});

describe("the map in the address bar", () => {
  it("writes and reads a view, and refuses nonsense", () => {
    const at = writeMapView({ latitude: 40.712345, longitude: -74.006, zoom: 12.34 });
    expect(at).toBe("40.7123,-74.0060,12.3");
    expect(readMapView(at)).toEqual({ latitude: 40.7123, longitude: -74.006, zoom: 12.3 });
    expect(readMapView("40.7,-74")).toBeNull();
    expect(readMapView("400,-74,12")).toBeNull();
  });

  it("shows the subway at first, and nothing when the person turns every line off", () => {
    expect(readOverlays({})).toEqual(["subway"]);
    expect(readOverlays(readExplorerSearch({ layers: writeOverlays([]) }))).toEqual([]);
    expect(readBusClasses({})).toEqual(["local", "sbs", "express"]);
    expect(readBusClasses({ buses: "sbs" })).toEqual(["sbs"]);
  });
});

describe("formatAddress", () => {
  it("turns the capitals of city records into plain writing", () => {
    expect(formatAddress("222 EAST 44TH STREET")).toBe("222 East 44th Street");
    expect(formatAddress("43-25 O'BRIEN AVENUE NE")).toBe("43-25 O'Brien Avenue NE");
    expect(formatAddress("Astoria near N/W train")).toBe("Astoria near N/W train");
    expect(formatAddress("90 SANDS STREET, DUMBO, NY 11201")).toBe("90 Sands Street, Dumbo, NY 11201");
    expect(formatAddress(null)).toBe("Address not stated");
  });
});
