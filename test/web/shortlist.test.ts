import { describe, expect, it } from "vitest";
import type { SavedBuilding } from "../../src/shared/saved-buildings";
import {
  canCompareMore,
  groupByMonth,
  readShortlist,
  type Shortlist,
  shortlistCsv,
  withBuilding,
  withChange,
  writeShortlist,
} from "../../src/web/state/shortlist";

const TODAY = "2026-12-31";
const PINE = { bbl: "1000410001", address: "66 Pine Street", borough: "Manhattan" };
const GOLD = { bbl: "3020490002", address: "343 Gold Street", borough: "Brooklyn" };

const saved = (details: Partial<SavedBuilding> = {}): SavedBuilding => ({
  ...PINE,
  moveIn: null,
  outreach: "Interested",
  note: "",
  isCompared: false,
  comparedListingKey: null,
  ...details,
});
const bblOf = (index: number) => `100000000${index}`;

describe("readShortlist", () => {
  it("gives back what was written", () => {
    const list = [saved({ moveIn: "2027-03-01", outreach: "Toured", note: "Quiet", isCompared: true })];
    expect(readShortlist(writeShortlist(list))).toEqual(list);
  });

  it("starts empty when the text is missing, damaged or something else", () => {
    for (const text of [null, "", "{not json", "null", "[]", '{"buildings":"none"}']) {
      expect(readShortlist(text)).toEqual([]);
    }
  });

  it("drops a damaged building and keeps the rest", () => {
    const text = JSON.stringify({ buildings: [7, { ...PINE, bbl: "../x" }, { ...GOLD }, { ...GOLD }] });
    expect(readShortlist(text)).toEqual([saved(GOLD)]);
  });

  it("repairs a value it does not know, and never compares more than four", () => {
    const odd = { ...PINE, moveIn: "2027-02-31", outreach: "Married", note: 4 };
    expect(readShortlist(JSON.stringify({ buildings: [odd] }))).toEqual([saved()]);
    const five = [1, 2, 3, 4, 5].map((index) => saved({ bbl: bblOf(index), isCompared: true }));
    expect(readShortlist(writeShortlist(five)).filter(({ isCompared }) => isCompared)).toHaveLength(4);
  });
});

describe("withBuilding", () => {
  it("updates a building that is saved already, and keeps its plan", () => {
    const list = [saved({ note: "Quiet", outreach: "Replied" })];
    const again = withBuilding(list, { ...PINE, address: "68 Pine Street" }, TODAY);
    expect(again).toEqual([saved({ note: "Quiet", outreach: "Replied", address: "68 Pine Street" })]);
  });

  it("gives a new building the month of the last one with a month, unless that has passed", () => {
    const monthOfNew = (list: Shortlist) => withBuilding(list, GOLD, TODAY).at(-1)?.moveIn;
    expect(monthOfNew([saved({ moveIn: "2027-03-01" })])).toBe("2027-03-01");
    expect(monthOfNew([saved({ moveIn: "2026-12-01" })])).toBe("2026-12-01");
    expect(monthOfNew([saved({ moveIn: "2026-11-01" })])).toBeNull();
    expect(monthOfNew([])).toBeNull();
  });
});

it("holds four buildings in Compare", () => {
  const four = [1, 2, 3, 4].map((index) => saved({ bbl: bblOf(index), isCompared: true }));
  expect(canCompareMore(four)).toBe(false);
  expect(canCompareMore(withChange(four, bblOf(1), { isCompared: false }))).toBe(true);
});

it("groups by month, the soonest first and no month last", () => {
  const months = [null, "2027-06-01", "2027-03-01", "2027-06-01"];
  const list = months.map((moveIn, index) => saved({ bbl: bblOf(index), moveIn }));
  const groups = groupByMonth(list).map(({ month, buildings }) => [month, buildings.length]);
  expect(groups).toEqual([
    ["2027-03-01", 1],
    ["2027-06-01", 2],
    [null, 1],
  ]);
});

describe("shortlistCsv", () => {
  it("quotes commas, quote marks and new lines", () => {
    const csv = shortlistCsv([saved({ moveIn: "2027-03-01", note: 'Said "yes", then\nno' })], "https://x.test");
    expect(csv.split("\r\n")).toEqual([
      "Address,Borough,Move in,Outreach,Note,Link",
      '66 Pine Street,Manhattan,2027-03,Interested,"Said ""yes"", then\nno",https://x.test/?building=1000410001',
    ]);
  });

  it("keeps a spreadsheet from running a note as a formula", () => {
    expect(shortlistCsv([saved({ note: "=1+1" })], "")).toContain(",'=1+1,");
  });
});
