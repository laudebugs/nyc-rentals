import { type Day, firstOfMonth, readDay } from "../../lib/days";

export const OUTREACH_STEPS = ["Interested", "Contacted", "Replied", "Toured"] as const;
type OutreachStep = (typeof OUTREACH_STEPS)[number];

export const MOST_COMPARED = 4;
/** Nothing reads it yet. It lets a later version tell which shape it finds. */
const VERSION = 1;

/** What a building needs to be saved. The rest of it is read again each time, so it never goes stale. */
export interface BuildingToSave {
  bbl: string;
  address: string;
  borough: string;
}

export interface SavedBuilding extends BuildingToSave {
  /** The first day of the month to move in. Null until the person picks one. */
  moveIn: Day | null;
  outreach: OutreachStep;
  note: string;
  isCompared: boolean;
  /** The listing that stands for the building in Compare. Null takes the one with the lowest rent. */
  comparedListingKey: string | null;
}

export type SavedChange = Partial<Omit<SavedBuilding, "bbl">>;

export type Shortlist = readonly SavedBuilding[];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string";

function readMonth(value: unknown): Day | null {
  const day = isText(value) ? readDay(value) : null;
  return day && firstOfMonth(day);
}

function readBuilding(value: unknown): SavedBuilding | null {
  if (!isRecord(value)) return null;
  const { bbl, address, borough, moveIn, outreach, note, isCompared, comparedListingKey } = value;
  if (!isText(bbl) || !/^\d{10}$/.test(bbl) || !isText(address) || !isText(borough)) return null;
  return {
    bbl,
    address,
    borough,
    moveIn: readMonth(moveIn),
    outreach: OUTREACH_STEPS.find((step) => step === outreach) ?? "Interested",
    note: isText(note) ? note : "",
    isCompared: isCompared === true,
    comparedListingKey: isText(comparedListingKey) ? comparedListingKey : null,
  };
}

/** Reads what the browser kept. Anything damaged is left out, and the rest stays. */
export function readShortlist(text: string | null): Shortlist {
  let kept: unknown;
  try {
    kept = JSON.parse(text ?? "null");
  } catch {
    return [];
  }
  if (!isRecord(kept) || !Array.isArray(kept.buildings)) return [];
  const byBbl = new Map<string, SavedBuilding>();
  let comparedCount = 0;
  for (const value of kept.buildings) {
    const building = readBuilding(value);
    if (!building || byBbl.has(building.bbl)) continue;
    const isCompared = building.isCompared && comparedCount < MOST_COMPARED;
    if (isCompared) comparedCount += 1;
    byBbl.set(building.bbl, { ...building, isCompared });
  }
  return [...byBbl.values()];
}

export const writeShortlist = (buildings: Shortlist): string => JSON.stringify({ version: VERSION, buildings });

/** A new building gets the month of the last building in the list that has one, because most people plan one move. */
export function withBuilding(list: Shortlist, { bbl, address, borough }: BuildingToSave, today: Day): Shortlist {
  if (list.some((saved) => saved.bbl === bbl)) return withChange(list, bbl, { address, borough });
  const lastMonth = list.flatMap(({ moveIn }) => moveIn ?? []).at(-1);
  const moveIn = lastMonth && lastMonth >= firstOfMonth(today) ? lastMonth : null;
  return [
    ...list,
    { bbl, address, borough, moveIn, outreach: "Interested", note: "", isCompared: false, comparedListingKey: null },
  ];
}

export const withChange = (list: Shortlist, bbl: string, change: SavedChange): Shortlist =>
  list.map((saved) => (saved.bbl === bbl ? { ...saved, ...change } : saved));

export const canCompareMore = (list: Shortlist): boolean =>
  list.filter(({ isCompared }) => isCompared).length < MOST_COMPARED;

export interface MonthGroup {
  month: Day | null;
  buildings: SavedBuilding[];
}

/** The soonest month first, and the buildings without a month last. */
export function groupByMonth(list: Shortlist): MonthGroup[] {
  const groups = new Map<Day | null, SavedBuilding[]>();
  for (const saved of list) groups.set(saved.moveIn, [...(groups.get(saved.moveIn) ?? []), saved]);
  return [...groups]
    .map(([month, buildings]) => ({ month, buildings }))
    .sort((one, other) => {
      if (one.month === null) return 1;
      if (other.month === null) return -1;
      return one.month.localeCompare(other.month);
    });
}

/** A spreadsheet runs a cell that starts with one of these as a formula, so such a cell gets a quote mark in front. */
const FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One line for each building. `siteUrl` is where the app runs, for the links. */
export function shortlistCsv(list: Shortlist, siteUrl: string): string {
  const rows = list.map(({ address, borough, bbl, moveIn, outreach, note }) => [
    address,
    borough,
    moveIn?.slice(0, 7) ?? "",
    outreach,
    note,
    `${siteUrl}/?building=${bbl}`,
  ]);
  return [["Address", "Borough", "Move in", "Outreach", "Note", "Link"], ...rows]
    .map((cells) => cells.map(csvCell).join(","))
    .join("\r\n");
}
