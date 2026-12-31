import { describe, expect, it } from "vitest";
import { FLOORS, INCOMES, RENTS, suggestNumbers } from "../../src/lib/number-suggestions";

describe("suggestNumbers", () => {
  it("offers the usual amounts in an empty field", () => {
    expect(suggestNumbers("", RENTS)).toEqual(RENTS.usual);
  });

  it.each([
    ["35", RENTS, [3500]],
    ["$3,5", RENTS, [3500]],
    ["45", INCOMES, [45_000, 450_000]],
    ["1", FLOORS, [1, 10, 11, 12, 13, 14, 15, 16]],
  ])("completes %j", (text, choices, expected) => {
    expect(suggestNumbers(text, choices)).toEqual(expected);
  });

  it.each(["3500", "3.5k", "about 3000"])("offers nothing more for %j", (text) => {
    expect(suggestNumbers(text, RENTS)).toEqual([]);
  });
});
