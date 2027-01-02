import { describe, expect, it } from "vitest";
import type { SavedEntry } from "../../src/shared/saved-buildings";
import { planSync, readOwner } from "../../src/web/account/list-owner";

const entry = (bbl: string, changedAt: number, isRemoved = false): SavedEntry => ({
  bbl,
  changedAt,
  building: isRemoved
    ? null
    : {
        bbl,
        address: "66 PINE STREET",
        borough: "Manhattan",
        moveIn: null,
        outreach: "Interested",
        note: "",
        isCompared: false,
        comparedListingKey: null,
      },
});
const [OLD, LATER, DROPPED] = [entry("1", 10), entry("2", 50), entry("3", 50, true)];

describe("planSync", () => {
  it("joins a list that nobody owns to the account", () => {
    expect(planSync(null, "maya", [OLD, LATER, DROPPED])).toEqual({
      entries: [OLD, LATER],
      isFirst: true,
      replacesList: false,
    });
  });

  it("sends removals too once the list is the person's own", () => {
    expect(planSync({ userId: "maya", leftAt: 20 }, "maya", [OLD, DROPPED])).toEqual({
      entries: [OLD, DROPPED],
      isFirst: false,
      replacesList: false,
    });
  });

  it("gives somebody else only what was saved after the last person signed out", () => {
    const entries = [OLD, LATER, DROPPED];
    const plan = { isFirst: true, replacesList: true };
    expect(planSync({ userId: "maya", leftAt: 20 }, "noor", entries)).toEqual({ entries: [LATER], ...plan });
    expect(planSync({ userId: "maya", leftAt: null }, "noor", entries)).toEqual({ entries: [], ...plan });
  });
});

it("readOwner counts a broken note as nobody", () => {
  expect(readOwner("{")).toBeNull();
  expect(readOwner('{"leftAt":1}')).toBeNull();
  expect(readOwner('{"userId":"maya"}')).toEqual({ userId: "maya", leftAt: null });
});
