import { isRecord, type SavedEntry } from "../../shared/saved-buildings";

/** Whose account the list in this browser was last the same as. */
export interface ListOwner {
  userId: string;
  /** When the person signed out, in milliseconds. Null while they are signed in. */
  leftAt: number | null;
}

export function readOwner(text: string | null): ListOwner | null {
  try {
    const kept: unknown = JSON.parse(text ?? "null");
    if (!isRecord(kept) || typeof kept.userId !== "string") return null;
    return { userId: kept.userId, leftAt: typeof kept.leftAt === "number" ? kept.leftAt : null };
  } catch {
    return null;
  }
}

interface SyncPlan {
  entries: SavedEntry[];
  /** The account does not know this browser's list yet, so the two are joined. */
  isFirst: boolean;
  /** What the browser holds belongs to somebody else, and must go. */
  replacesList: boolean;
}

/**
 * What to send to the account of `userId`. A list that nobody owns joins it. After somebody else, only what was saved
 * since they signed out does: their notes are theirs, and their own account has them.
 */
export function planSync(owner: ListOwner | null, userId: string, entries: readonly SavedEntry[]): SyncPlan {
  if (owner?.userId === userId) return { entries: [...entries], isFirst: false, replacesList: false };
  const leftAt = owner?.leftAt ?? Number.POSITIVE_INFINITY;
  const own = owner ? entries.filter(({ changedAt }) => changedAt > leftAt) : entries;
  return {
    entries: own.filter(({ building }) => building !== null),
    isFirst: true,
    replacesList: owner !== null,
  };
}
