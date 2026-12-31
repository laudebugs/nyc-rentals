import { describe, expect, it } from "vitest";
import type { ApplicationPolicyItem, BuildingListingItem, NearestTransitItem } from "../../src/shared/types";
import { compareHomes, contactFor, homeToCompare, indexOfLowest } from "../../src/web/building/compare";
import { describeOpenings, describeTiming } from "../../src/web/building/planning";
import { AGENT, BENCHMARK, buildingDetail, HOME } from "./building-detail-fixture";

const TODAY = "2026-12-31";
const home = (details: Partial<BuildingListingItem>): BuildingListingItem => ({ ...HOME, ...details });

describe("describeOpenings", () => {
  const homes = [
    home({}),
    home({ availableImmediate: true, availableDate: "2027-02-01" }),
    home({ availableDate: "2027-03-31" }),
    home({ moveOutDate: "2027-04-01" }),
  ];

  it("counts the homes that open by the end of the month, and those after", () => {
    expect(describeOpenings(homes, "2027-03-01", TODAY)).toBe(
      "4 homes listed. 1 opens by the end of March 2027, 1 opens after that",
    );
    expect(describeOpenings(homes, null, TODAY)).toBe("4 homes listed. 2 open later");
  });

  it("says no more than the listings do", () => {
    expect(describeOpenings([home({})], "2027-03-01", TODAY)).toBe("1 home listed");
    expect(describeOpenings([], "2027-03-01", TODAY)).toBe("Nothing listed now");
  });
});

describe("describeTiming", () => {
  const lowSeason = { borough: "Manhattan", startMonth: 11, endMonth: 1, months: [11, 12, 1], sampleYears: 17 };
  const rentHistory = [
    { month: "2026-10", medianAskingRent: 4900, yoyChangePct: -2 },
    { month: "2026-11", medianAskingRent: null, yoyChangePct: null },
  ];
  const hints = { borough: "Manhattan", lowSeason, rentHistory };

  it("says when the month is a cheap one, and how rents moved by the last figure", () => {
    expect(describeTiming(hints, "2027-01-01")).toBe(
      "Asking rents in Manhattan are usually lower from November to January, going by 17 years. January is one of those months. Asking rents fell 2% in the year to October 2026.",
    );
    expect(describeTiming(hints, "2027-06-01")).not.toContain("one of those months");
  });

  it("stays quiet without figures", () => {
    expect(describeTiming({ borough: "Bronx", lowSeason: null, rentHistory: [] }, null)).toBeNull();
  });
});

describe("compareHomes", () => {
  const stop = { mode: "subway", stopId: "1", stopName: "Wall St", lines: ["2"], distanceM: 200, walkMinutes: 3 };
  const policy = { incomeMultiple: "40 times the rent", guarantorPolicy: null } as ApplicationPolicyItem;
  const stated = buildingDetail({
    listings: [home({ listingKey: "dear", rent: 5000 }), home({ listingKey: "cheap", rent: 3200 })],
    applicationPolicy: policy,
    nearestTransit: [stop satisfies NearestTransitItem],
    benchmarks: { acsRentPaid: null, streetEasyAsking: null, hudZipSafmr: BENCHMARK },
  });
  const bare = buildingDetail();
  const factsOf = (picked: string | null) => {
    const homes = [stated, bare].map((detail) => ({ detail, home: homeToCompare(detail, picked) }));
    return new Map(compareHomes(homes, TODAY).map((fact) => [fact.label, fact.values]));
  };

  it("shows the lowest rent until a home is picked", () => {
    expect(factsOf(null).get("Rent")).toEqual(["$3,200", "Nothing listed"]);
    expect(factsOf("dear").get("Rent")).toEqual(["$5,000", "Nothing listed"]);
    expect(factsOf("gone").get("Rent")).toEqual(["$3,200", "Nothing listed"]);
  });

  it("leaves a gap where nobody stated a policy, a fee or a record", () => {
    const facts = factsOf(null);
    expect(facts.get("Income needed")).toEqual(["40 times the rent", null]);
    expect(facts.get("Guarantor")).toEqual([null, null]);
    expect(facts.get("Fees")).toEqual([null, "Nothing listed"]);
    expect(facts.get("Open violations")).toEqual([null, null]);
    expect(facts.get("Voucher limit")).toEqual(["$200 under the voucher limit", "Nothing listed"]);
    expect(facts.get("Walk to the subway")).toEqual(["3 min to Wall St", null]);
  });

  it("marks one lowest value, and none for a tie or a single value", () => {
    expect(indexOfLowest([5, null, 3])).toBe(2);
    expect(indexOfLowest([3, 3, 5])).toBeNull();
    expect(indexOfLowest([null, 3])).toBeNull();
  });

  it("names nobody to ask when only a loan company is on file", () => {
    const detail = buildingDetail({ entities: [AGENT] });
    expect(contactFor({ detail, home: null })?.name).toBe("Rose Associates");
    const servicer = { ...detail, building: { ...detail.building, isMortgageServicer: true } };
    expect(contactFor({ detail: servicer, home: null })).toBeNull();
  });
});
