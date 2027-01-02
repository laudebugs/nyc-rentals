import { type Day, firstOfMonth } from "../../lib/days";
import {
  type BuildingToSave,
  isRecord,
  readSavedBuilding,
  type SavedBuilding,
  type SavedEntry,
} from "../../shared/saved-buildings";

export const MOST_COMPARED = 4;
/** Nothing reads it yet. It lets a later version tell which shape it finds. */
const VERSION = 1;

export type SavedChange = Partial<Omit<SavedBuilding, "bbl">>;

export type Shortlist = readonly SavedBuilding[];

/**
 * When each building last changed, in milliseconds, by its number. A number that is not in the list stands for a
 * building that the person took out. Lists from before 2027 have no times.
 */
export type ChangeTimes = Readonly<Record<string, number>>;

function readKept(text: string | null): Record<string, unknown> {
  try {
    const kept: unknown = JSON.parse(text ?? "null");
    return isRecord(kept) ? kept : {};
  } catch {
    return {};
  }
}

export function readChangeTimes(text: string | null): ChangeTimes {
  const { changedAt } = readKept(text);
  if (!isRecord(changedAt)) return {};
  return Object.fromEntries(
    Object.entries(changedAt).filter((entry): entry is [string, number] => Number.isSafeInteger(entry[1])),
  );
}

/**
 * Notes the time for each building that differs between two lists, or that only one of them has. It is always later than
 * the time before it, so a change counts even on a device whose clock runs behind.
 */
export function withChangeTimes(times: ChangeTimes, last: Shortlist, next: Shortlist, now: number): ChangeTimes {
  const changed = { ...times };
  const stamp = (bbl: string) => {
    changed[bbl] = Math.max(now, (times[bbl] ?? 0) + 1);
  };
  for (const saved of next) if (!last.includes(saved)) stamp(saved.bbl);
  for (const { bbl } of last) if (!next.some((saved) => saved.bbl === bbl)) stamp(bbl);
  return changed;
}

/** Reads what the browser kept. Anything damaged is left out, and the rest stays. */
export function readShortlist(text: string | null): Shortlist {
  const kept = readKept(text);
  if (!Array.isArray(kept.buildings)) return [];
  const byBbl = new Map<string, SavedBuilding>();
  let comparedCount = 0;
  for (const value of kept.buildings) {
    const building = readSavedBuilding(value);
    if (!building || byBbl.has(building.bbl)) continue;
    const isCompared = building.isCompared && comparedCount < MOST_COMPARED;
    if (isCompared) comparedCount += 1;
    byBbl.set(building.bbl, { ...building, isCompared });
  }
  return [...byBbl.values()];
}

export const writeShortlist = (buildings: Shortlist, changedAt: ChangeTimes = {}): string =>
  JSON.stringify({ version: VERSION, buildings, changedAt });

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

export const toSavedEntries = (list: Shortlist, times: ChangeTimes): SavedEntry[] => [
  ...list.map((building) => ({ bbl: building.bbl, changedAt: times[building.bbl] ?? 0, building })),
  ...Object.entries(times)
    .filter(([bbl]) => !list.some((saved) => saved.bbl === bbl))
    .map(([bbl, changedAt]) => ({ bbl, changedAt, building: null })),
];

/**
 * The list after the account answered. The buildings keep their places, and those from other devices go to the end. The
 * account already chose the later change, so only a building that changed since it was sent keeps what this browser has.
 */
export function withAccountEntries(
  here: readonly SavedEntry[],
  entries: readonly SavedEntry[],
  sent: readonly SavedEntry[],
): { buildings: Shortlist; changedAt: ChangeTimes } {
  const sentTimes = new Map(sent.map(({ bbl, changedAt }) => [bbl, changedAt]));
  const byBbl = new Map(here.map((entry) => [entry.bbl, entry]));
  for (const entry of entries) {
    const known = byBbl.get(entry.bbl);
    if (!known || known.changedAt === sentTimes.get(entry.bbl)) byBbl.set(entry.bbl, entry);
  }
  const merged = [...byBbl.values()];
  return {
    buildings: merged.flatMap(({ building }) => building ?? []),
    changedAt: Object.fromEntries(merged.map(({ bbl, changedAt }) => [bbl, changedAt])),
  };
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
