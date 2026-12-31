import { describe, expect, it } from "vitest";
import type { BoroughHoldings, ManagerSummary } from "../../src/shared/types";
import { managersIn, opensManager, readManagersSearch, sortManagers } from "../../src/web/managers/search";

function manager(entityName: string, boroughs: BoroughHoldings[]): ManagerSummary {
  return {
    slug: entityName.toLowerCase(),
    entityName,
    directLeasing: true,
    leasingPhone: null,
    leasingEmail: null,
    leasingUrl: null,
    accessibilityUrl: null,
    incomeMultiple: null,
    guarantorPolicy: null,
    applicationFee: null,
    petPolicy: null,
    requiredDocs: [],
    sourceUrl: "https://example.org",
    policySourceUrl: null,
    portalCount: 0,
    buildingsCount: boroughs.reduce((total, { buildings }) => total + buildings, 0),
    boroughs,
  };
}

const MANAGERS = [
  manager("Many Small", [
    { borough: "Bronx", buildings: 9, homes: 90 },
    { borough: "Queens", buildings: 1, homes: 5 },
  ]),
  manager("Few Large", [{ borough: "Queens", buildings: 2, homes: 800 }]),
  manager("Unmatched", []),
];
const namesIn = (borough?: string, order = {}) =>
  sortManagers(managersIn(MANAGERS, borough), order).map(({ manager: { entityName } }) => entityName);

describe("the managers' table", () => {
  it("starts with the most buildings, and keeps a manager without any we can match", () => {
    expect(namesIn()).toEqual(["Many Small", "Few Large", "Unmatched"]);
  });

  it("counts only the chosen borough, and leaves out managers with nothing there", () => {
    expect(managersIn(MANAGERS, "Queens").map(({ buildings, homes }) => [buildings, homes])).toEqual([
      [1, 5],
      [2, 800],
    ]);
    expect(namesIn("Queens")).toEqual(["Few Large", "Many Small"]);
    expect(namesIn("Bronx")).toEqual(["Many Small"]);
  });

  it("sorts by name and by homes, both ways", () => {
    expect(namesIn(undefined, { sort: "name" })).toEqual(["Few Large", "Many Small", "Unmatched"]);
    expect(namesIn(undefined, { sort: "name", reversed: true })).toEqual(["Unmatched", "Many Small", "Few Large"]);
    expect(namesIn(undefined, { sort: "homes" })).toEqual(["Few Large", "Many Small", "Unmatched"]);
  });

  it("drops what it does not know from the address bar", () => {
    expect(readManagersSearch({ view: "cards", borough: "Kings", sort: "rent", reversed: "no" })).toEqual({});
    const known = { view: "split", borough: "Queens", manager: "few-large", sort: "homes", reversed: true };
    expect(readManagersSearch(known)).toEqual(known);
  });

  it("makes a step for the Back button when a preview opens, and not when it changes", () => {
    expect(opensManager({}, { manager: "one" })).toBe(true);
    expect(opensManager({ manager: "one" }, { manager: "two" })).toBe(false);
  });
});
