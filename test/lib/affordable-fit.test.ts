import { describe, expect, it } from "vitest";
import { findFit, type HouseholdNeed, homesThatFit } from "../../src/shared/affordable-fit";
import type { AffordableHome, AffordableOpportunityItem } from "../../src/shared/types";

const ONE_BED: AffordableHome = {
  beds: [1],
  amiPercent: 60,
  rentMin: 1800,
  rentMax: 1800,
  households: [
    { sizeMin: 1, sizeMax: 1, incomeMin: 65_418, incomeMax: 71_280 },
    { sizeMin: 2, sizeMax: 2, incomeMin: 65_418, incomeMax: 81_420 },
  ],
};
const WAITING_LIST: AffordableHome = {
  beds: [0, 1, 2, 3],
  amiPercent: 60,
  rentMin: 1686,
  rentMax: 2470,
  households: [{ sizeMin: 1, sizeMax: 7, incomeMin: 61_098, incomeMax: 126_240 }],
};

const need = (given: Partial<HouseholdNeed>): HouseholdNeed => ({
  beds: null,
  household: null,
  income: null,
  ...given,
});

function building(given: Partial<AffordableOpportunityItem>): AffordableOpportunityItem {
  const noBands = { eli: null, vli: null, li: null, mi: null, mid: null };
  return {
    homes: [],
    bedSizes: [],
    incomeMin: null,
    incomeMax: null,
    amiUnits: noBands,
    totalAffordableUnits: null,
    ...given,
  } as AffordableOpportunityItem;
}

describe("a building whose notice was read", () => {
  it.each([
    [{ household: 2, income: 81_420 }, "fits"],
    [{ household: 2, income: 81_421 }, "no"],
    [{ household: 1, income: 81_420 }, "no"],
    [{ household: 1, income: 65_417 }, "no"],
    [{ household: 2, income: 70_000, beds: 2 }, "no"],
    [{ household: 2 }, "maybe"],
    [{ income: 70_000 }, "maybe"],
    [{}, "maybe"],
  ] as const)("%j: %s", (given, fit) => {
    expect(findFit(building({ homes: [ONE_BED] }), need(given))).toBe(fit);
  });

  it.each([
    // One person's limit at 60% is $71,280, though the span goes up to the limit of seven people.
    [{ household: 1, income: 71_280 }, "maybe"],
    [{ household: 1, income: 71_281 }, "no"],
    [{ household: 5, income: 100_000, beds: 0 }, "no"],
    [{ household: 5, income: 100_000, beds: 2 }, "maybe"],
  ] as const)("never promises a home from a span of sizes, %j: %s", (given, fit) => {
    expect(findFit(building({ homes: [WAITING_LIST] }), need(given))).toBe(fit);
    expect(homesThatFit([WAITING_LIST], need(given))).toEqual([]);
  });
});

describe("a lottery, which states no incomes", () => {
  const lottery = building({
    bedSizes: [0, 1],
    amiUnits: { eli: null, vli: 2, li: 3, mi: null, mid: null },
    totalAffordableUnits: 5,
  });

  it.each([
    [{ household: 2, income: 108_560 }, "maybe"],
    [{ household: 2, income: 108_561 }, "no"],
    [{ household: 2, income: 5_000 }, "maybe"],
    [{ income: 900_000 }, "maybe"],
    [{ household: 4 }, "no"],
    [{ beds: 2 }, "no"],
  ] as const)("%j: %s", (given, fit) => {
    expect(findFit(lottery, need(given))).toBe(fit);
  });

  it("stays while some of its homes are in no income band", () => {
    expect(findFit({ ...lottery, totalAffordableUnits: 6 }, need({ household: 2, income: 900_000 }))).toBe("maybe");
  });
});
