import {
  joinSavedEntries,
  LONGEST_NOTE,
  MOST_SAVED,
  mergeSavedEntries,
  readSavedEntry,
  type SavedEntry,
} from "../../shared/saved-buildings";

interface SavedRow {
  bbl: string;
  changed_at: number;
  building_json: string | null;
}

export async function readSaved(db: D1Database, userId: string): Promise<SavedEntry[]> {
  const { results } = await db
    .prepare("SELECT bbl, changed_at, building_json FROM saved_buildings WHERE user_id = ? ORDER BY rowid")
    .bind(userId)
    .all<SavedRow>();
  return results.flatMap(({ bbl, changed_at, building_json }) => {
    const building: unknown = building_json === null ? null : JSON.parse(building_json);
    return readSavedEntry({ bbl, changedAt: changed_at, building }) ?? [];
  });
}

/** Reads what a browser sent. Null when it is not a list of saved buildings, or too long to be one person's. */
export function readSentEntries(value: unknown, now: number): SavedEntry[] | null {
  if (!Array.isArray(value) || value.length > MOST_SAVED) return null;
  const entries = value.map(readSavedEntry);
  if (!entries.every((entry) => entry !== null)) return null;
  return entries.map((entry) => ({
    ...entry,
    // A clock that runs ahead would otherwise win over every later change.
    changedAt: Math.min(entry.changedAt, now),
    building: entry.building && { ...entry.building, note: entry.building.note.slice(0, LONGEST_NOTE) },
  }));
}

/** Brings a browser's list and the account together, and gives back all that the account then holds. */
export async function syncSaved(
  db: D1Database,
  userId: string,
  sent: readonly SavedEntry[],
  { isFirst, now }: { isFirst: boolean; now: number },
): Promise<SavedEntry[]> {
  const held = await readSaved(db, userId);
  const merged = isFirst ? joinSavedEntries(held, sent, now) : mergeSavedEntries(held, sent);
  const changed = merged.filter((entry) => !held.includes(entry)).slice(0, Math.max(0, MOST_SAVED * 2 - held.length));
  if (changed.length === 0) return held;
  await db
    .prepare(
      `INSERT INTO saved_buildings (user_id, bbl, changed_at, building_json)
       SELECT ?, value ->> 'bbl', value ->> 'changedAt', value ->> 'building' FROM json_each(?) WHERE true
       ON CONFLICT (user_id, bbl) DO UPDATE SET
         changed_at = excluded.changed_at, building_json = excluded.building_json
       -- Another device may have written since the list was read.
       WHERE excluded.changed_at > saved_buildings.changed_at`,
    )
    .bind(userId, JSON.stringify(changed))
    .run();
  return readSaved(db, userId);
}
