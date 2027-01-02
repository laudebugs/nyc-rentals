import { type Day, firstOfMonth, readDay } from "../lib/days";

export const OUTREACH_STEPS = ["Interested", "Contacted", "Replied", "Toured"] as const;
type OutreachStep = (typeof OUTREACH_STEPS)[number];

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

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string";

function readMonth(value: unknown): Day | null {
  const day = isText(value) ? readDay(value) : null;
  return day && firstOfMonth(day);
}

/** Reads one saved building. Null when it names none, and a value it does not know gets its default. */
export function readSavedBuilding(value: unknown): SavedBuilding | null {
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

/** A saved building and when it last changed. Without a `building` the person took it out at that time. */
export interface SavedEntry {
  bbl: string;
  /** Milliseconds since 1970. Zero when the browser kept no time. */
  changedAt: number;
  building: SavedBuilding | null;
}

/** The most saved buildings, and removed ones, that one account holds. */
export const MOST_SAVED = 1000;
export const LONGEST_NOTE = 5000;

export function readSavedEntry(value: unknown): SavedEntry | null {
  if (!isRecord(value)) return null;
  const { bbl, changedAt, building } = value;
  if (!isText(bbl) || !/^\d{10}$/.test(bbl) || !Number.isSafeInteger(changedAt)) return null;
  const saved = building === null ? null : readSavedBuilding(building);
  if (building !== null && saved?.bbl !== bbl) return null;
  return { bbl, changedAt: Number(changedAt), building: saved };
}

/** For each building the later change wins. With the same time the first list wins. */
export function mergeSavedEntries(mine: readonly SavedEntry[], theirs: readonly SavedEntry[]): SavedEntry[] {
  const byBbl = new Map(mine.map((entry) => [entry.bbl, entry]));
  for (const entry of theirs) {
    const known = byBbl.get(entry.bbl);
    if (!known || entry.changedAt > known.changedAt) byBbl.set(entry.bbl, entry);
  }
  return [...byBbl.values()];
}

/**
 * Joins a browser's list to an account that it was not part of before. Nothing of either may be lost, so a building that
 * the account once dropped comes back, and two different notes are kept one below the other.
 */
export function joinSavedEntries(
  account: readonly SavedEntry[],
  browser: readonly SavedEntry[],
  now: number,
): SavedEntry[] {
  const joined = browser.flatMap((entry): SavedEntry[] => {
    const { building } = entry;
    if (!building) return [];
    const known = account.find(({ bbl }) => bbl === entry.bbl);
    if (!known) return [entry];
    if (!known.building) return [{ ...entry, changedAt: now }];
    const [later, earlier] =
      entry.changedAt > known.changedAt ? [building, known.building] : [known.building, building];
    const note = joinNotes(later.note, earlier.note);
    return [
      note === known.building.note && later === known.building
        ? known
        : { ...entry, changedAt: now, building: { ...later, note } },
    ];
  });
  return mergeSavedEntries(joined, account);
}

function joinNotes(later: string, earlier: string): string {
  if (later.includes(earlier)) return later;
  return earlier.includes(later) ? earlier : `${later}\n${earlier}`;
}
